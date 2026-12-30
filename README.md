<div align="center">

<img src="docs/icon.png" width="128" alt="Photo Lab Desk icon">

# Photo Lab Desk

### Every print and restoration job, numbered, pictured and tracked.

[![Latest release](https://img.shields.io/github/v/release/VecPrime/PhotoLabDesk?style=for-the-badge&label=version&color=38bdf8)](https://github.com/VecPrime/PhotoLabDesk/releases/latest)
![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-2563eb?style=for-the-badge)
![Built with Tauri](https://img.shields.io/badge/built%20with-Tauri%20v2-24c8db?style=for-the-badge&logo=tauri&logoColor=white)
![Auto update](https://img.shields.io/badge/updates-automatic-16a34a?style=for-the-badge)

## [⬇️ Download for Windows](https://github.com/VecPrime/PhotoLabDesk/releases/latest)

<img src="docs/dashboard.png" width="860" alt="Orders dashboard showing five example orders">

</div>

---

## ✨ Highlights

<table>
<tr>
<td width="50%" valign="top">

### 🔢 Orders that number themselves
`2027-001`, `2027-002` and on, listed in strict order. Numbers are never reused.

### ➕ Many sizes on one order
Press **+** for another print size, scan size or restoration. 4×6, 8×10 and 11×14 all go on one job sheet, each with its own count and price.

### 🖼️ Up to 15 photos per order
Drop, paste or pick them.

### 💵 Prices and due dates
Photo paper, canvas, scanning and restoration are priced for you. Change a rate, or set your own price for any size under **Prices**. Saved orders keep what they were quoted, and late jobs turn red.

### 📁 A folder for every order
One click opens the order's photos with tidy file names, ready to print or hand over.

</td>
<td width="50%" valign="top">

### 🧾 A summary for every order
Printing, scanning and restoration itemised, with discount and VAT. Copy it, send it, or print a quote or workshop ticket.

### 💬 WhatsApp, written for you
Send a quote with its price breakdown, or tell the customer the order is ready.

### 🔁 Returning customers
Type a name or number and the rest fills in, with past orders listed.

### 🪟 Framing details on every order
Consultant, photos sent to frame, frame and frame number, matting colour and size, glazing and finished size. Take a deposit and the balance due works itself out.

### 🗓️ Monthly report
**Report → All jobs** lists every order taken in a month with its status, total and balance. **Outstanding** shows only what has not been collected. Print either, save a PDF or export a CSV.

### 📇 Customer database
**Customers** keeps every name and number, with order count, total spent and last order. Search, add, edit, start a new order or export the list.

### 📋 Status at a glance
Received → In Progress → Ready for Pickup → Given/Completed, moved on with one click.

### 🔎 Find anything
Search by order number, customer, phone, branch or notes. Sort any column.

### 💾 Backs itself up
Choose a USB drive or OneDrive folder once, and orders and photos are copied there as you work.

### ⚡ Stays quick
Paged order list, screen-sized previews, finished years filed away and a low-power mode.

</td>
</tr>
</table>

## 🔍 Everything about a job on one page

<div align="center">
<img src="docs/compare.png" width="860" alt="Order page with a photo viewer">
</div>

## 🎨 Make it yours

Six colour presets or any two colours of your own, dark or light, your own picture or GIF behind glass panels, adjustable blur, shade, corners and text size, plus switches for animations, colour glows and the drifting background.

<div align="center">
<img src="docs/appearance.png" width="860" alt="Appearance settings in dark mode">
</div>

## 🚀 Install

1. Download `PhotoLabDesk_x.y.z_x64-setup.exe` from [Releases](https://github.com/VecPrime/PhotoLabDesk/releases/latest).
2. Run it. If Windows SmartScreen appears, choose **More info**, then **Run anyway** (the installer isn't code-signed).
3. That's it. The app checks for updates when it opens and every four hours.

## 🔒 Your data

| What | Where |
|---|---|
| Orders, photos, daily copies | `%APPDATA%\com.vecprime.photolabdesk` |
| Finished years | `archive-YYYY.json` beside the order list, still shown in the app |
| Photos no order uses | `photos\unused`, removed after 30 days |
| Order photo folders | `Pictures\Photo Lab Desk` |
| Automatic backup | The folder you choose, under `PhotoLabDesk-auto-backup` |

Records are never part of this repository. The daily copy covers the order list only, so choose a backup folder under **Appearance → Shop and data** to protect photos. The backup never deletes, so photos from deleted orders stay in it.

---

<div align="center">

Building or releasing? See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

</div>
