#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::NotificationExt;
struct Server(Mutex<Child>);
impl Drop for Server {
    fn drop(&mut self) {
        if let Ok(p) = self.0.get_mut() {
            let _ = p.kill();
            let _ = p.wait();
        }
    }
}
fn focus(app: &tauri::AppHandle, palette: bool) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        if palette {
            let _ =
                w.eval("window.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true}))");
        }
    }
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let packaged = app.path().resource_dir()?.join("runtime");
            let (root, python) = if packaged.join("backend/start.py").is_file() {
                (packaged.clone(), packaged.join("python/python.exe"))
            } else {
                let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .parent()
                    .unwrap()
                    .to_owned();
                (dev.clone(), dev.join(".venv/Scripts/python.exe"))
            };
            let mut cmd = Command::new(python);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            let mut child = cmd
                .current_dir(root)
                .arg("backend/start.py")
                .env("NEXORA_NATIVE", "1")
                .env_remove("NEXORA_TEST")
                .stdout(Stdio::piped())
                .spawn()?;
            let mut output = BufReader::new(child.stdout.take().unwrap());
            let mut line = String::new();
            output.read_line(&mut line)?;
            if !line.starts_with("http://127.0.0.1:8765/#") {
                let _ = child.kill();
                return Err("Local server failed. Check port 8765 and Python dependencies.".into());
            }
            app.manage(Server(Mutex::new(child)));
            let probe = cfg!(debug_assertions)
                && std::env::var("NEXORA_NATIVE_PROBE").as_deref() == Ok("1");
            let handle = app.handle().clone();
            if probe {
                let timer = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(60));
                    timer.exit(2);
                });
            }
            std::thread::spawn(move || {
                for event in output.lines().map_while(Result::ok) {
                    if probe && event == "authenticated-library" {
                        println!("Native WebView authenticated and loaded the library");
                        handle.exit(0);
                        break;
                    }
                }
            });
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(line.trim().parse()?))
                .visible(!probe)
                .title("NEXORA AI")
                .inner_size(1180., 780.)
                .min_inner_size(760., 540.)
                .on_navigation(|url| {
                    url.scheme() == "http"
                        && url.host_str() == Some("127.0.0.1")
                        && url.port() == Some(8765)
                })
                .build()?;
            let show = MenuItem::with_id(app, "show", "Open Nexora", true, None::<&str>)?;
            let palette = MenuItem::with_id(app, "palette", "Commands", true, None::<&str>)?;
            let exit = MenuItem::with_id(app, "exit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &palette, &exit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Nexora AI")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => focus(app, false),
                    "palette" => focus(app, true),
                    "exit" => app.exit(0),
                    _ => (),
                })
                .build(app)?;
            if app
                .global_shortcut()
                .on_shortcut("Ctrl+Shift+Space", |app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        focus(app, true)
                    }
                })
                .is_err()
            {
                eprintln!("Shortcut unavailable. Use Ctrl K.");
            }
            if !probe {
                let _ = app
                    .notification()
                    .builder()
                    .title("Nexora AI")
                    .body("Local workspace ready")
                    .show();
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Nexora startup failed")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(s) = app.try_state::<Server>() {
                    if let Ok(mut p) = s.0.lock() {
                        let _ = p.kill();
                        let _ = p.wait();
                    }
                }
            }
        });
}
