#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::sync::Mutex;
use tauri::Manager;

const PORT: u16 = 34179;
struct LocalServer(Mutex<Option<std::process::Child>>);

fn main() {
    let app = tauri::Builder::default()
        .manage(LocalServer(Mutex::new(None)))
        .setup(|app| {
            #[cfg(not(debug_assertions))]
            {
                use std::{net::{TcpListener, TcpStream}, process::{Command, Stdio}, time::{Duration, Instant}};
                let probe = TcpListener::bind(("127.0.0.1", PORT))?;
                drop(probe);
                let runtime = app.path().resource_dir()?.join("runtime");
                let executable = runtime.join(if cfg!(windows) { "node.exe" } else { "node" });
                let mut command = Command::new(executable);
                command.arg(runtime.join("app/server/index.mjs"))
                    .current_dir(runtime.join("app"))
                    .env("HOST", "127.0.0.1")
                    .env("PORT", PORT.to_string())
                    .env("NODE_ENV", "production")
                    .stdin(Stdio::null());
                #[cfg(windows)]
                {
                    use std::os::windows::process::CommandExt;
                    command.creation_flags(0x08000000);
                }
                let mut child = command.spawn()?;
                let deadline = Instant::now() + Duration::from_secs(30);
                loop {
                    if let Some(status) = child.try_wait()? {
                        return Err(format!("Purefolio local server exited: {status}").into());
                    }
                    if TcpStream::connect(("127.0.0.1", PORT)).is_ok() { break; }
                    if Instant::now() >= deadline {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err("Purefolio local server did not start within 30 seconds".into());
                    }
                    std::thread::sleep(Duration::from_millis(100));
                }
                *app.state::<LocalServer>().0.lock().map_err(|e| e.to_string())? = Some(child);
            }
            tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::External(
                format!("http://127.0.0.1:{PORT}").parse()?
            ))
                .title("Purefolio").inner_size(1200.0, 820.0).min_inner_size(380.0, 600.0)
                .build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Could not start Purefolio locally");
    app.run(|handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Ok(mut server) = handle.state::<LocalServer>().0.lock() {
                if let Some(mut child) = server.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
        }
    });
}
