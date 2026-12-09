use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { .. } = event {
                // Flush IndexedDB vehicle state cleanly before exiting on Windows
                let _ = window.eval(
                    "window.dispatchEvent(new CustomEvent('mudlands:flush-save'));"
                );
            }
        })
        .setup(|app| {
            if let Some(main_win) = app.get_webview_window("main") {
                let _ = main_win.set_title("MUDLANDS — Offroad. Explore. Conquer.");
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MUDLANDS desktop application");
}
