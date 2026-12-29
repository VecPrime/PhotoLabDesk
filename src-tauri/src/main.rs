#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::{collections::{BTreeMap, HashSet}, fs, io::Write, path::{Path, PathBuf}, sync::Mutex, time::{Duration, SystemTime, UNIX_EPOCH}};
use chrono::Datelike;
use tauri::{ipc::{InvokeBody, Request}, AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

type R<T> = Result<T, String>;
fn err<E: std::fmt::Display>(e: E) -> String { e.to_string() }

fn root(app: &AppHandle) -> R<PathBuf> {
    let dir = app.path().app_data_dir().map_err(err)?;
    fs::create_dir_all(dir.join("photos")).map_err(err)?;
    fs::create_dir_all(dir.join("backups")).map_err(err)?;
    Ok(dir)
}

/// Write to a temporary file first so a power cut never leaves half a file.
fn write_atomic(path: &Path, bytes: &[u8]) -> R<()> {
    let tmp = path.with_extension("tmp");
    let mut f = fs::File::create(&tmp).map_err(err)?;
    f.write_all(bytes).and_then(|_| f.sync_all()).map_err(err)?;
    drop(f);
    fs::rename(&tmp, path).map_err(err)
}

/// Photo names are generated here; anything else is refused.
fn safe(name: &str) -> R<&str> {
    let ok = !name.is_empty() && !name.contains("..")
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '.');
    if ok { Ok(name) } else { Err("Bad photo name".into()) }
}

/// Keeps the first copy of each day, and the 30 most recent days.
fn daily_backup(dir: &Path) {
    let today = dir.join("backups").join(format!("orders-{}.json", chrono::Local::now().format("%Y-%m-%d")));
    if !today.exists() {
        let _ = fs::copy(dir.join("orders.json"), &today);
    }
    if let Ok(entries) = fs::read_dir(dir.join("backups")) {
        let mut files: Vec<_> = entries.flatten().map(|e| e.path()).collect();
        files.sort();
        for old in files.iter().rev().skip(30) {
            let _ = fs::remove_file(old);
        }
    }
}

/// The years that have their own file, with the path of each.
fn archives(dir: &Path) -> Vec<(i64, PathBuf)> {
    let Ok(entries) = fs::read_dir(dir) else { return Vec::new() };
    entries.flatten().filter_map(|e| {
        let name = e.file_name().into_string().ok()?;
        let year = name.strip_prefix("archive-")?.strip_suffix(".json")?.parse().ok()?;
        Some((year, e.path()))
    }).collect()
}

fn read_json(file: &Path) -> R<Value> {
    let text = fs::read_to_string(file).map_err(err)?;
    serde_json::from_str(&text).map_err(|e| format!("{} is damaged ({e}). Copies are in the backups folder next to it.", file.display()))
}

/// The order list, with finished years put back in.
fn read_records(dir: &Path) -> R<Value> {
    let mut data = read_json(&dir.join("orders.json"))?;
    let Some(orders) = data["orders"].as_object_mut() else { return Err("orders.json has no order list".into()) };
    let current: HashSet<i64> = orders.values().filter_map(|o| o["year"].as_i64()).collect();
    for (year, file) in archives(dir) {
        // A year that is in the main file is newer than any archive left behind for it.
        if current.contains(&year) { continue }
        let old = read_json(&file)?;
        let Some(old) = old["orders"].as_object() else { return Err(format!("{} has no order list", file.display())) };
        orders.extend(old.clone());
    }
    Ok(data)
}

/// Past years where every order has been given go into their own file,
/// so the file rewritten on every save stays small.
fn write_records(dir: &Path, mut data: Value, this_year: i64) -> R<()> {
    let Some(orders) = data["orders"].as_object_mut() else { return Err("Refused to save an empty record set".into()) };
    let mut open = HashSet::new();
    let mut years: BTreeMap<i64, serde_json::Map<String, Value>> = BTreeMap::new();
    for o in orders.values() {
        if let Some(y) = o["year"].as_i64() {
            if y >= this_year || o["status"].as_i64() != Some(3) { open.insert(y); }
        }
    }
    orders.retain(|id, o| match o["year"].as_i64() {
        Some(y) if !open.contains(&y) => { years.entry(y).or_default().insert(id.clone(), o.clone()); false }
        _ => true,
    });
    // Archives first: until the main file is replaced, it still holds these orders.
    for (year, list) in &years {
        let file = dir.join(format!("archive-{year}.json"));
        let bytes = serde_json::to_vec_pretty(&json!({ "orders": list })).map_err(err)?;
        if fs::read(&file).ok().as_deref() != Some(&bytes[..]) {
            write_atomic(&file, &bytes)?;
            let _ = fs::copy(&file, dir.join("backups").join(format!("archive-{year}.json")));
        }
    }
    write_atomic(&dir.join("orders.json"), &serde_json::to_vec_pretty(&data).map_err(err)?)?;
    for (year, file) in archives(dir) {
        if !years.contains_key(&year) { let _ = fs::remove_file(file); }
    }
    Ok(())
}

fn strings<'a>(value: &'a Value, into: &mut HashSet<&'a str>) {
    match value {
        Value::String(s) => { into.insert(s); }
        Value::Array(a) => a.iter().for_each(|v| strings(v, into)),
        Value::Object(o) => o.values().for_each(|v| strings(v, into)),
        _ => {}
    }
}

/// The photo a file belongs to, if the app made the file.
fn photo_of(file: &str) -> Option<&str> {
    let name = file.strip_suffix(".thumb.jpg").or_else(|| file.strip_suffix(".view.jpg")).unwrap_or(file);
    let stem = name.strip_prefix('p')?.split('.').next()?;
    (!stem.is_empty() && stem.bytes().all(|b| b.is_ascii_digit())).then_some(name)
}

/// Photos that no order uses are set aside in photos/unused, and removed 30 days later.
/// Setting aside first means an old or restored order list can't destroy pictures.
fn tidy_photos(dir: &Path, data: &Value, today: chrono::NaiveDate, min_age: Duration) {
    let mut used = HashSet::new();
    strings(data, &mut used);
    let photos = dir.join("photos");
    let unused = photos.join("unused");
    for entry in fs::read_dir(&photos).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let Some(photo) = photo_of(&name) else { continue };
        let old = entry.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_some_and(|a| a >= min_age);
        if used.contains(photo) || !old { continue }
        let to = unused.join(today.to_string());
        if fs::create_dir_all(&to).is_ok() { let _ = fs::rename(entry.path(), to.join(&name)); }
    }
    for entry in fs::read_dir(&unused).into_iter().flatten().flatten() {
        let expired = entry.file_name().to_str().and_then(|n| n.parse::<chrono::NaiveDate>().ok()).is_some_and(|d| (today - d).num_days() > 30);
        if expired { let _ = fs::remove_dir_all(entry.path()); }
    }
}

#[tauri::command]
fn load(app: AppHandle) -> R<Value> {
    let dir = root(&app)?;
    let data: Value = if dir.join("orders.json").exists() {
        let value = read_records(&dir)?;
        daily_backup(&dir);
        tidy_photos(&dir, &value, chrono::Local::now().date_naive(), Duration::from_secs(24 * 3600));
        value
    } else {
        Value::Null
    };
    Ok(json!({ "data": data, "photoDir": dir.join("photos"), "sep": std::path::MAIN_SEPARATOR.to_string() }))
}

#[tauri::command]
fn save(app: AppHandle, data: Value) -> R<()> {
    write_records(&root(&app)?, data, chrono::Local::now().year().into())
}

fn body<'a>(request: &'a Request, header: &str) -> R<(&'a [u8], String)> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("Expected a file".into()) };
    let value = request.headers().get(header).and_then(|v| v.to_str().ok()).ok_or("Missing file details")?;
    Ok((bytes, value.to_string()))
}

#[tauri::command]
fn save_photo(app: AppHandle, request: Request) -> R<String> {
    let (bytes, ext) = body(&request, "ext")?;
    if !["jpg", "png", "webp", "gif", "bmp"].contains(&ext.as_str()) {
        return Err("Unsupported image type".into());
    }
    let stamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(err)?.as_nanos();
    let name = format!("p{stamp}.{ext}");
    write_atomic(&root(&app)?.join("photos").join(&name), bytes)?;
    Ok(name)
}

#[tauri::command]
fn save_thumb(app: AppHandle, request: Request) -> R<()> {
    let (bytes, name) = body(&request, "name")?;
    let file = format!("{}.thumb.jpg", safe(&name)?);
    fs::write(root(&app)?.join("photos").join(file), bytes).map_err(err)
}

/// A screen-sized copy, so the order page opens quickly. The original is untouched.
#[tauri::command]
fn save_view(app: AppHandle, request: Request) -> R<()> {
    let (bytes, name) = body(&request, "name")?;
    let file = format!("{}.view.jpg", safe(&name)?);
    write_atomic(&root(&app)?.join("photos").join(file), bytes)
}

#[tauri::command]
fn read_photo(app: AppHandle, name: String) -> R<tauri::ipc::Response> {
    let bytes = fs::read(root(&app)?.join("photos").join(safe(&name)?)).map_err(err)?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
fn delete_photo(app: AppHandle, name: String) -> R<()> {
    let photos = root(&app)?.join("photos");
    let name = safe(&name)?;
    let _ = fs::remove_file(photos.join(format!("{name}.thumb.jpg")));
    let _ = fs::remove_file(photos.join(format!("{name}.view.jpg")));
    fs::remove_file(photos.join(name)).map_err(err)
}

#[tauri::command]
async fn export_csv(app: AppHandle, name: String, text: String) -> R<bool> {
    let Some(path) = app.dialog().file().set_file_name(name).add_filter("CSV", &["csv"]).blocking_save_file() else { return Ok(false) };
    fs::write(path.into_path().map_err(err)?, text).map_err(err)?;
    Ok(true)
}

const RESTORE: &str = "To restore: close Photo Lab Desk, open its data folder (Appearance > Open data folder),\r\nand copy orders.json, any archive files and the photos folder from here into it.\r\n";

/// Copies to a temporary name first, so an unplugged drive never leaves half a file under the real name.
fn copy_whole(from: &Path, to: &Path) -> R<()> {
    let tmp = to.with_extension("part");
    fs::copy(from, &tmp).map_err(err)?;
    fs::rename(&tmp, to).map_err(err)
}

/// Copies the records and any photos the destination does not have yet. Returns how many photos were new.
/// Nothing in the destination is deleted.
fn copy_backup(from: &Path, to: &Path) -> R<u32> {
    fs::create_dir_all(to.join("photos")).map_err(err)?;
    let mut added = 0;
    for entry in fs::read_dir(from.join("photos")).map_err(err)? {
        let entry = entry.map_err(err)?;
        let name = entry.file_name().to_string_lossy().into_owned();
        // Previews are made again when needed.
        if !entry.path().is_file() || name.ends_with(".view.jpg") || name.ends_with(".tmp") { continue }
        let dest = to.join("photos").join(&name);
        if fs::metadata(&dest).map(|m| m.len()).ok() != Some(entry.metadata().map_err(err)?.len()) {
            copy_whole(&entry.path(), &dest)?;
            if !name.ends_with(".thumb.jpg") { added += 1 }
        }
    }
    // Records go last, so they never point at photos that have not arrived.
    for (year, file) in archives(from) {
        copy_whole(&file, &to.join(format!("archive-{year}.json")))?;
    }
    copy_whole(&from.join("orders.json"), &to.join("orders.json"))?;
    fs::write(to.join("HOW TO RESTORE.txt"), RESTORE).map_err(err)?;
    Ok(added)
}

/// The running copy in the folder staff chose, with a month of dated order lists.
fn mirror(from: &Path, folder: &Path, today: chrono::NaiveDate) -> R<u32> {
    // A missing drive must be reported, not quietly recreated somewhere else.
    if !folder.is_dir() || folder.starts_with(from) {
        return Err("The backup folder can't be reached".into());
    }
    let to = folder.join("PhotoLabDesk-auto-backup");
    let history = to.join("history");
    fs::create_dir_all(&history).map_err(err)?;
    // Keep the list as it stood before today's first change to the backup.
    let dated = history.join(format!("orders-{today}.json"));
    let added = copy_backup(from, &to)?;
    if !dated.exists() { copy_whole(&to.join("orders.json"), &dated)?; }
    let mut files: Vec<_> = fs::read_dir(&history).map_err(err)?.flatten().map(|e| e.path()).collect();
    files.sort();
    for old in files.iter().rev().skip(30) { let _ = fs::remove_file(old); }
    Ok(added)
}

static BACKING_UP: Mutex<()> = Mutex::new(());

#[tauri::command]
async fn auto_backup(app: AppHandle, folder: String) -> R<u32> {
    let from = root(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _one_at_a_time = BACKING_UP.lock().unwrap_or_else(|e| e.into_inner());
        mirror(&from, Path::new(&folder), chrono::Local::now().date_naive())
    }).await.map_err(err)?
}

#[tauri::command]
async fn pick_folder(app: AppHandle) -> R<Option<String>> {
    let Some(folder) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    Ok(Some(folder.into_path().map_err(err)?.display().to_string()))
}

#[tauri::command]
async fn backup(app: AppHandle) -> R<Option<String>> {
    let Some(folder) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let to = folder.into_path().map_err(err)?.join(format!("PhotoLabDesk-backup-{}", chrono::Local::now().format("%Y-%m-%d-%H%M%S")));
    copy_backup(&root(&app)?, &to)?;
    Ok(Some(to.display().to_string()))
}

#[derive(serde::Deserialize)]
struct Copy_ { name: String, label: String }

/// A folder per order with readable file names, for printing or handing over.
/// It is a copy: the app's own photos are never moved.
fn fill_order_folder(photos: &Path, folder: &Path, files: &[Copy_]) -> R<()> {
    if folder.exists() {
        // Only remove files this function made, so anything staff added stays.
        for entry in fs::read_dir(folder).map_err(err)?.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if ["photo-", "before-", "after-"].iter().any(|p| name.starts_with(p)) {
                fs::remove_file(entry.path()).map_err(err)?;
            }
        }
    }
    fs::create_dir_all(folder).map_err(err)?;
    for file in files {
        let name = safe(&file.name)?;
        let label = safe(&file.label)?;
        let ext = name.rsplit('.').next().unwrap_or("jpg");
        fs::copy(photos.join(name), folder.join(format!("{label}.{ext}"))).map_err(err)?;
    }
    Ok(())
}

#[tauri::command]
async fn order_folder(app: AppHandle, id: String, files: Vec<Copy_>) -> R<()> {
    let folder = app.path().picture_dir().map_err(err)?.join("Photo Lab Desk").join(safe(&id)?);
    fill_order_folder(&root(&app)?.join("photos"), &folder, &files)?;
    app.opener().open_path(folder.display().to_string(), None::<&str>).map_err(err)
}

#[tauri::command]
fn open_folder(app: AppHandle) -> R<()> {
    app.opener().open_path(root(&app)?.display().to_string(), None::<&str>).map_err(err)
}

/// Percent-encodes a message for use inside a link.
fn encode(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

/// Opens WhatsApp with the message written; staff press send themselves.
#[tauri::command]
fn whatsapp(app: AppHandle, number: String, text: String) -> R<()> {
    if number.len() < 8 || !number.chars().all(|c| c.is_ascii_digit()) {
        return Err("Not a phone number".into());
    }
    app.opener().open_url(format!("https://wa.me/{number}?text={}", encode(&text)), None::<&str>).map_err(err)
}

#[tauri::command]
fn call(app: AppHandle, number: String) -> R<()> {
    if number.is_empty() || !number.chars().all(|c| c.is_ascii_digit() || c == '+') {
        return Err("Not a phone number".into());
    }
    app.opener().open_url(format!("tel:{number}"), None::<&str>).map_err(err)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        // The page shows the window once it has painted; this covers the case where it never does.
        .setup(|app| {
            if let Some(w) = app.get_webview_window("main") {
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(5));
                    let _ = w.show();
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![load, save, save_photo, save_thumb, save_view, read_photo, delete_photo, order_folder, export_csv, backup, auto_backup, pick_folder, open_folder, call, whatsapp])
        .run(tauri::generate_context!())
        .expect("failed to start Photo Lab Desk");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn messages_cannot_break_out_of_the_link() {
        assert_eq!(encode("Hi Jo & co #1?"), "Hi%20Jo%20%26%20co%20%231%3F");
    }

    #[test]
    fn photo_names_cannot_escape_the_folder() {
        assert!(safe("p123.jpg").is_ok());
        assert!(safe("../orders.json").is_err());
        assert!(safe("a/b.jpg").is_err());
        assert!(safe("").is_err());
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pld-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("photos")).unwrap();
        fs::create_dir_all(dir.join("backups")).unwrap();
        dir
    }
    fn order(year: i64, status: i64, photo: &str) -> Value {
        json!({ "year": year, "status": status, "photos": [{ "ref": photo }] })
    }

    #[test]
    fn finished_years_are_archived_and_come_back_on_load() {
        let dir = scratch("archive");
        let data = json!({ "counters": { "2027": 2 }, "orders": {
            "2027-001": order(2027, 3, "p1.jpg"), "2027-002": order(2027, 3, "p2.jpg"),
            "2028-001": order(2028, 3, "p3.jpg") } });
        write_records(&dir, data.clone(), 2028).unwrap();
        assert_eq!(read_json(&dir.join("orders.json")).unwrap()["orders"].as_object().unwrap().len(), 1);
        assert!(dir.join("archive-2027.json").exists());
        assert_eq!(read_records(&dir).unwrap(), data);

        // Reopening an old order brings its whole year back to the main file.
        let mut reopened = data.clone();
        reopened["orders"]["2027-002"]["status"] = json!(1);
        write_records(&dir, reopened.clone(), 2028).unwrap();
        assert!(!dir.join("archive-2027.json").exists());
        assert_eq!(read_records(&dir).unwrap(), reopened);

        // A deleted order stays deleted.
        write_records(&dir, data.clone(), 2028).unwrap();
        let mut fewer = data.clone();
        fewer["orders"].as_object_mut().unwrap().remove("2027-002");
        write_records(&dir, fewer.clone(), 2028).unwrap();
        assert_eq!(read_records(&dir).unwrap(), fewer);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn only_unused_photos_are_set_aside_and_purged_later() {
        let dir = scratch("tidy");
        for f in ["p1.jpg", "p1.jpg.thumb.jpg", "p1.jpg.view.jpg", "p2.jpg", "p2.jpg.view.jpg", "staff.jpg"] {
            fs::write(dir.join("photos").join(f), "x").unwrap();
        }
        let data = json!({ "orders": { "2027-001": order(2027, 0, "p1.jpg") } });
        let day = |d: &str| d.parse::<chrono::NaiveDate>().unwrap();
        tidy_photos(&dir, &data, day("2027-02-01"), Duration::from_secs(3600));
        assert!(dir.join("photos/p2.jpg").exists(), "new files are left alone");
        tidy_photos(&dir, &data, day("2027-02-01"), Duration::ZERO);
        for f in ["p1.jpg", "p1.jpg.thumb.jpg", "p1.jpg.view.jpg", "staff.jpg"] {
            assert!(dir.join("photos").join(f).exists(), "{f}");
        }
        assert!(dir.join("photos/unused/2027-02-01/p2.jpg").exists());
        assert!(dir.join("photos/unused/2027-02-01/p2.jpg.view.jpg").exists());
        tidy_photos(&dir, &data, day("2027-04-01"), Duration::ZERO);
        assert!(!dir.join("photos/unused/2027-02-01").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn automatic_backup_adds_new_photos_and_reports_a_missing_drive() {
        let dir = scratch("from");
        let to = scratch("to");
        fs::write(dir.join("photos/p1.jpg"), "one").unwrap();
        fs::write(dir.join("photos/p1.jpg.view.jpg"), "small").unwrap();
        fs::write(dir.join("orders.json"), "{}").unwrap();
        let day = "2027-02-01".parse().unwrap();
        assert_eq!(mirror(&dir, &to, day).unwrap(), 1);
        assert_eq!(mirror(&dir, &to, day).unwrap(), 0);
        fs::remove_file(dir.join("photos/p1.jpg")).unwrap();
        mirror(&dir, &to, day).unwrap();
        let out = to.join("PhotoLabDesk-auto-backup");
        assert!(out.join("photos/p1.jpg").exists(), "backups never delete");
        assert!(!out.join("photos/p1.jpg.view.jpg").exists());
        assert!(out.join("history/orders-2027-02-01.json").exists());
        assert!(mirror(&dir, &to.join("unplugged"), day).is_err());
        assert!(!to.join("unplugged").exists());
        fs::remove_dir_all(dir).unwrap();
        fs::remove_dir_all(to).unwrap();
    }

    #[test]
    fn order_folder_holds_every_photo_and_keeps_staff_files() {
        let tmp = std::env::temp_dir().join(format!("pld-{}", std::process::id()));
        let (photos, folder) = (tmp.join("photos"), tmp.join("2027-001"));
        fs::create_dir_all(&photos).unwrap();
        fs::create_dir_all(&folder).unwrap();
        fs::write(photos.join("p1.jpg"), "one").unwrap();
        fs::write(photos.join("p2.png"), "two").unwrap();
        fs::write(folder.join("before-9.jpg"), "old").unwrap();
        fs::write(folder.join("artwork.psd"), "mine").unwrap();
        let files = [Copy_ { name: "p1.jpg".into(), label: "photo-1".into() }, Copy_ { name: "p2.png".into(), label: "photo-2".into() }];
        fill_order_folder(&photos, &folder, &files).unwrap();
        let mut names: Vec<_> = fs::read_dir(&folder).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
        names.sort();
        assert_eq!(names, ["artwork.psd", "photo-1.jpg", "photo-2.png"]);
        fs::remove_dir_all(tmp).unwrap();
    }
}
