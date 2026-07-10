use std::net::TcpListener;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::Manager;

// Guarda o processo do Python pra matar quando o app fechar
struct PythonServer(Mutex<Option<Child>>);

/// Encontra uma porta TCP livre
fn find_free_port() -> u16 {
    let listener = TcpListener::bind("127.0.0.1:0")
        .expect("Falha ao buscar porta livre");
    listener.local_addr().unwrap().port()
}

/// Aguarda o servidor Python responder na porta
fn wait_for_port(port: u16, timeout_secs: u64) -> bool {
    let start = std::time::Instant::now();
    while start.elapsed().as_secs() < timeout_secs {
        if let Ok(_) = std::net::TcpStream::connect(("127.0.0.1", port)) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    false
}

/// Sobe o servidor Python do Gran Sasso em uma porta dinâmica
fn start_python_server(app_handle: &tauri::AppHandle) -> Option<u16> {
    #[cfg(not(debug_assertions))]
    {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/juliocezar".to_string());
        let ui_path = std::path::PathBuf::from(&home).join("Documents/GranSasso/ui.py");
        let server_dir = ui_path.parent().unwrap().to_path_buf();

        if !ui_path.exists() {
            eprintln!("❌ ui.py não encontrado em: {}", ui_path.display());
            return None;
        }

        let port = find_free_port();
        println!("🔧 Porta livre: {}", port);

        match Command::new("python3")
            .arg(&ui_path)
            .current_dir(&server_dir)
            .env("GRAN_SASSO_PORT", port.to_string())
            .stdout(Stdio::null())
            .stderr(Stdio::inherit())
            .spawn()
        {
            Ok(child) => {
                println!("✅ Servidor Python iniciado (PID {}, porta {})", child.id(), port);
                let state = app_handle.state::<PythonServer>();
                *state.0.lock().unwrap() = Some(child);

                if wait_for_port(port, 10) {
                    println!("✅ Porta {} respondendo", port);
                    Some(port)
                } else {
                    eprintln!("❌ Servidor não respondeu na porta {}", port);
                    None
                }
            }
            Err(e) => {
                eprintln!("❌ Erro ao iniciar servidor Python: {}", e);
                None
            }
        }
    }

    #[cfg(debug_assertions)]
    {
        // Dev: beforeDevCommand + devUrl cuidam disso
        None
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(PythonServer(Mutex::new(None)))
        .setup(|app| {
            // Em produção, inicia servidor e redireciona webview
            #[cfg(not(debug_assertions))]
            if let Some(port) = start_python_server(app.handle()) {
                let url = format!("http://localhost:{}", port);
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.navigate(url.parse().unwrap());
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<PythonServer>();
                let mut guard = state.0.lock().unwrap();
                if let Some(ref mut child) = *guard {
                    let _ = child.kill();
                    let _ = child.wait();
                    println!("🛑 Servidor Python encerrado");
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Erro ao executar Gran Sasso");
}
