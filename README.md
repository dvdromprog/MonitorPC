# GameMonitor — Монитор ПК и живой оверлей

Настольное и веб-приложение для мониторинга ресурсов компьютера в реальном времени (FPS, время кадра, видеокарта, процессор, ОЗУ, диск) с настраиваемым оверлеем и встроенным многопоточным стресс-тестом ПК.

## Сборка установочного `.exe` через GitHub Actions

Репозиторий уже полностью настроен для автоматической сборки Windows-установщика (`.exe`) на серверах GitHub:

1. Загрузите проект в свой репозиторий на GitHub (ветка `main` или `master`).
2. Откройте вкладку **Actions** в вашем репозитории на GitHub.
3. Workflow **`Build Windows Installer (.exe)`** запустится автоматически при пуше (или нажмите **Run workflow** вручную).
4. После завершения сборки скачайте архив **`GameMonitor-Windows-x64`** из раздела **Artifacts**:
   - `GameMonitor-1.0.0-x64.exe` — классический установщик Windows (NSIS) с выбором папки и ярлыками.
   - `GameMonitor-Portable-1.0.0-x64.exe` — портативная версия, запускаемая без установки.
5. При создании тега `v1.0.0` (`git tag v1.0.0 && git push --tags`) готовые `.exe` автоматически прикрепятся к **GitHub Releases**.

## Локальная сборка на Windows

```bash
npm install --legacy-peer-deps
npm install --no-save --legacy-peer-deps electron@33.2.1 electron-builder@25.1.8
npm run build:desktop
npx electron-builder --win --x64 --publish never
```

Готовые файлы появятся в папке `release/`.

## Расширенные аппаратные датчики на Windows

Приложение автоматически считывает данные ОС через `systeminformation`, параметры видеокарт NVIDIA через `nvidia-smi` и при наличии запущенного **LibreHardwareMonitor** (`Options -> Remote Web Server -> Run` на порту `8085`) подхватывает точные температуры CPU Package / GPU Hotspot / NVMe SSD, напряжение и мощность в ваттах.
