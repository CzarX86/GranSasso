# Gran Sasso → Tauri (Sidecar)

|**Agendado:** 17/jun (tarde) — **Concluído** ✅
|**Abordagem:** Opção A — Sidecar Python no Tauri

## Objetivo
Empacotar a UI do Gran Sasso como app desktop nativo macOS (.app).
API HTTP continua acessível via curl/scripts/automações.

## Setup inicial

1. **Verificar Rust toolchain**
   ```bash
   rustc --version
   cargo --version
   ```

2. **Instalar Tauri CLI**
   ```bash
   cargo install tauri-cli
   ```

3. **Criar projeto Tauri dentro de GranSasso**
   ```bash
   cd ~/Documents/GranSasso
   cargo tauri init
   ```
   - Nome: GranSasso
   - Window title: Gran Sasso
   - Dev URL: http://localhost:8765
   - Build command: (vazio — usamos o server Python)
   - Frontend dist: (vazio)

## Configurar sidecar

4. **Adicionar sidecar no `tauri.conf.json`**
   - Incluir `shell` plugin
   - Configurar `sidecar` para rodar `python3 ../ui.py`
   - Definir `beforeDevCommand` e `beforeBuildCommand`

5. **Permissões no `capabilities/`**
   - `shell:allow-spawn` para o sidecar
   - `shell:allow-execute` para scripts

## Webview

6. **Criar `src-tauri/index.html`** — meta refresh ou JS redirect para `http://localhost:8765`
7. Ou melhor: **Manter o HTML inline** que carrega os dados via fetch() — igual o ui.py faz hoje, mas servido pelo Tauri em vez do Python. Assim o webview não depende de HTTP externo.

   **Decisão pendente:** Usar webview apontando pra `localhost:8765` (mais simples) ou servir HTML estático pelo Tauri e usar fetch pro sidecar (mais robusto, sem dependência de porta).

## Empacotamento

8. **Testar dev mode**
   ```bash
   cargo tauri dev
   ```

9. **Build de produção**
   ```bash
   cargo tauri build
   ```
   - Gera `.app` em `src-tauri/target/release/bundle/`
   - Precisa empacotar Python runtime (ou assumir Python instalado)

## Empacotar Python runtime

Opções:
  - **Assumir Python no sistema** (mais simples, ~10MB no app)
  - **Usar PyOxidizer / Nuitka** (empacota Python + deps num binário, ~30-50MB)
  - **Portable Python** (extrair no primeiro run, ~40MB)

Para o MVP, assumir Python no sistema é aceitável — a Granja só roda no Mac do Julio.

## Estrutura final esperada

```
~/Documents/GranSasso/
├── ui.py                    # (existente, inalterado)
├── gran_sasso.db            # (existente)
├── TAURI-PLAN.md            # (este arquivo)
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/
│   │   └── default.json
│   ├── icons/               # ícones do app
│   └── src/
│       ├── main.rs          # inicia sidecar + webview
│       └── lib.rs           # comandos Tauri (se necessário)
└── web/                     # (opcional) HTML estático servido pelo Tauri
    ├── index.html
    ├── style.css
    └── app.js
```

## Perguntas a resolver durante implementação

1. `tauri.conf.json` — qual versão do Tauri? (v2 é atual, v1 ainda suportado)
2. Porta do sidecar — fixa 8765 ou aleatória?
3. HTML inline vs. redirect pro server Python?
4. Precisa de ícone personalizado?
5. Precisa assinar pra notarizado (Apple) ou só uso local?
