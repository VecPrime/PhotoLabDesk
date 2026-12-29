#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde_json::{json, Value};
use std::{fs, io::Write, path::{Path, PathBuf}, time::{SystemTime, UNIX_EPOCH}};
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

#[tauri::command]
fn load(app: AppHandle) -> R<Value> {
    let dir = root(&app)?;
    let file = dir.join("orders.json");
    let data: Value = if file.exists() {
        let text = fs::read_to_string(&file).map_err(err)?;
        let value: Value = serde_json::from_str(&text).map_err(|e| format!("{} is damaged ({e}). Copies are in the backups folder next to it.", file.display()))?;
        daily_backup(&dir);
        value
    } else {
        Value::Null
    };
    Ok(json!({ "data": data, "photoDir": dir.join("photos"), "sep": std::path::MAIN_SEPARATOR.to_string() }))
}

#[tauri::command]
fn save(app: AppHandle, data: Value) -> R<()> {
    if !data["orders"].is_object() {
        return Err("Refused to save an empty record set".into());
    }
    let dir = root(&app)?;
    write_atomic(&dir.join("orders.json"), &serde_json::to_vec_pretty(&data).map_err(err)?)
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

#[tauri::command]
fn delete_photo(app: AppHandle, name: String) -> R<()> {
    let photos = root(&app)?.join("photos");
    let name = safe(&name)?;
    let _ = fs::remove_file(photos.join(format!("{name}.thumb.jpg")));
    fs::remove_file(photos.join(name)).map_err(err)
}

#[tauri::command]
async fn export_csv(app: AppHandle, name: String, text: String) -> R<bool> {
    let Some(path) = app.dialog().file().set_file_name(name).add_filter("CSV", &["csv"]).blocking_save_file() else { return Ok(false) };
    fs::write(path.into_path().map_err(err)?, text).map_err(err)?;
    Ok(true)
}

fn copy_backup(from: &Path, to: &Path) -> R<()> {
    fs::create_dir_all(to.join("photos")).map_err(err)?;
    fs::copy(from.join("orders.json"), to.join("orders.json")).map_err(err)?;
    for entry in fs::read_dir(from.join("photos")).map_err(err)? {
        let entry = entry.map_err(err)?;
        fs::copy(entry.path(), to.join("photos").join(entry.file_name())).map_err(err)?;
    }
    Ok(())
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
        .invoke_handler(tauri::generate_handler![load, save, save_photo, save_thumb, delete_photo, order_folder, export_csv, backup, open_folder, call, whatsapp])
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
