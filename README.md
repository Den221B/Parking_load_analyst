# Parking Load Analyst

Система анализа загруженности парковки на основе компьютерного зрения.

Определяет занятость парковочных мест по изображениям с камер видеонаблюдения: детектирует транспортные средства (YOLOv5mu), вычисляет перекрытие с размеченными слотами, агрегирует метрики, визуализирует результаты и генерирует отчёты.

**Accuracy на тестовой выборке: 98.42%** (Precision 98.29%, Recall 98.90%, F1 98.60%)

---

## Структура проекта

```
Parking_project_fs/
├── backend/                # Backend-сервис (FastAPI, :8001)
│   ├── app/
│   │   ├── main.py         # REST API, Prometheus, SSE
│   │   ├── core.py         # Simulation loop, call_inference, SSE publish
│   │   ├── state.py        # In-memory state: metrics, configs, sys_metrics
│   │   ├── config_io.py    # Загрузка CSV конфигураций камер
│   │   └── report.py       # Генерация PDF-отчётов (ReportLab + matplotlib)
│   ├── configs/            # CSV-конфигурации парковочных мест (9 камер, 320 слотов)
│   ├── Dockerfile
│   └── requirements.txt
│
├── inference/              # Inference-сервис (FastAPI + YOLO, :8000)
│   ├── app/
│   │   ├── main.py         # API: POST /infer, GET /health, warmup при старте
│   │   ├── infer.py        # YOLO детекция + overlap + аннотация
│   │   ├── geometry.py     # Математика: rescale, overlap_frac_slot
│   │   └── config.py       # Пороги: model, conf, iou, thr, imgsz
│   ├── Dockerfile
│   └── requirements.txt
│
├── frontend/               # Web-интерфейс (Next.js 14 + React + TypeScript, :3000)
│   ├── app/
│   │   └── page.tsx        # Корневой компонент, глобальный SSE, 4 вкладки
│   └── src/
│       ├── components/
│       │   ├── InteractivePanel.tsx   # Загрузка фото → обработка → результат
│       │   ├── SimulationPanel.tsx    # Start/Stop симуляции, live-картинка
│       │   ├── MetricsPanel.tsx       # Графики occupancy, PDF-отчёт
│       │   ├── MonitoringPanel.tsx    # Системные метрики: latency, ошибки, uptime
│       │   ├── TopTabs.tsx            # Переключатель вкладок
│       │   └── CameraSelector.tsx     # Выбор камеры
│       └── lib/
│           ├── api.ts       # HTTP-обёртки (fetch)
│           └── types.ts     # TypeScript-типы
│
├── data/day1/              # Данные для симуляции (кадры по камерам)
├── notebooks/
│   └── experiments.ipynb   # Эксперименты: подбор модели и порогов (ЛР3)
├── docs/                   # Отчёты по лабораторным работам
│   ├── lab1_report.md
│   ├── lab2_report.md
│   ├── lab3_report.md
│   ├── lab4_report.md
│   ├── confusion_matrix.png
│   └── accuracy_per_camera.png
├── docker-compose.yml
└── README.md
```

---

## Архитектура

Три микросервиса в Docker Compose:

```
Frontend (:3000)  ←— HTTP REST + SSE —→  Backend (:8001)  ←— POST /infer —→  Inference (:8000)
   Next.js                                  FastAPI                             FastAPI + YOLOv5mu
   React + Recharts                         Оркестрация                         Детекция + Геометрия
   4 вкладки                                State, SSE, PDF                     Аннотация
```

**Логика обработки:**

1. Изображение с камеры → Backend
2. Backend отправляет изображение + JSON конфигурации слотов → Inference
3. Inference: YOLO детектирует транспорт (классы COCO: car, motorcycle, bus, truck)
4. Для каждого слота: `overlap = Area(slot ∩ vehicle) / Area(slot)`. Если overlap ≥ 0.40 → occupied
5. Результат (метрики + аннотированное изображение) → Backend → Frontend

Нейросеть используется только для детекции транспорта. Занятость слотов определяется алгоритмически — это позволяет адаптировать систему к новым парковкам без переобучения модели (достаточно обновить CSV-конфигурацию).

---

## Финальная модель и параметры

| Параметр | Значение |
|---|---|
| Модель | YOLOv5mu (pretrained COCO) |
| imgsz | 960 |
| det_conf | 0.02 |
| det_iou (NMS) | 0.50 |
| slot_overlap_thr | 0.40 |

**Метрики на тестовой выборке (25 872 слот-предсказания):**

| Метрика | Значение |
|---|---|
| Accuracy | 0.9842 |
| Precision | 0.9829 |
| Recall | 0.9890 |
| F1 | 0.9860 |

Параметры подобраны в серии из 38 экспериментов (10 моделей, 5 значений imgsz, подбор conf и threshold). Подробности — в [docs/lab3_report.md](docs/lab3_report.md) и [notebooks/experiments.ipynb](notebooks/experiments.ipynb).

---

## Запуск

### Требования

- Docker и docker-compose
- NVIDIA GPU + nvidia-docker (опционально; без GPU модель работает на CPU)

### Быстрый старт

```bash
docker-compose up --build
```

После запуска:

| Сервис | URL |
|---|---|
| Web-интерфейс | http://localhost:3000 |
| Backend API (Swagger) | http://localhost:8001/docs |
| Inference API (Swagger) | http://localhost:8000/docs |
| Prometheus-метрики | http://localhost:8001/prometheus |
| Системные метрики (JSON) | http://localhost:8001/system_metrics |
| Health check (backend) | http://localhost:8001/health |
| Health check (inference) | http://localhost:8000/health |

### Примеры API-запросов

```bash
# Список камер
curl http://localhost:8001/cameras

# Обработка одного изображения
curl -X POST http://localhost:8001/process_image \
  -F "camera_label=camera5" \
  -F "image=@path/to/image.jpg"

# Запуск симуляции (обработка data/day1/ по всем камерам)
curl -X POST http://localhost:8001/simulation/start \
  -F "interval_sec=5.0"

# Остановка симуляции
curl -X POST http://localhost:8001/simulation/stop

# Скачать PDF-отчёт
curl -o report.pdf "http://localhost:8001/report/pdf?camera_label=all&source=simulation"

# Получить бизнес-метрики (occupancy по камерам)
curl http://localhost:8001/metrics

# Получить системные метрики (latency, ошибки, uptime)
curl http://localhost:8001/system_metrics
```

### Взаимодействие через UI

Откройте http://localhost:3000 — четыре вкладки:

- **Интерактив** — загрузите изображение, выберите камеру, нажмите «Обработать». Результат: карточки метрик (total/occupied/free/%), аннотированное фото, таблица per_slot.
- **Симуляция** — нажмите Start. Система последовательно обрабатывает кадры из data/day1/ по всем 9 камерам с интервалом 5 секунд. Live-картинка и метрики обновляются через SSE. Переключение камер — в селекторе.
- **Метрики** — графики occupancy% по камере и агрегированный по всей парковке (Recharts). Настройка PDF-отчёта (камера, источник, число точек) и скачивание.
- **Мониторинг** — системный дашборд с auto-refresh: uptime, total requests, errors, avg/p95 latency, график latency по времени, распределение по бакетам, запросы по камерам.

---

## Мониторинг

**Structured logging** — каждый запрос логируется: timestamp, camera_label, latency_ms, status, количество детекций. Формат JSON.

**Prometheus** — эндпоинт `/prometheus` экспортирует стандартные метрики FastAPI (http_requests_total, http_request_duration_seconds, http_requests_in_progress) через prometheus-fastapi-instrumentator.

**Системные метрики** — эндпоинт `/system_metrics` возвращает агрегированные данные: total_requests, total_errors, uptime_sec, avg_latency_ms, p95_latency_ms, разбивка по камерам. Используется вкладкой «Мониторинг» в UI.

**Health checks** — `/health` на backend и inference. Docker healthcheck перезапускает контейнер при 3 неудачных проверках.

---

## Данные и конфигурация

**Датасет:** CNRPark+EXT ([cnrpark.it](http://cnrpark.it/)) — 9 камер, 164 парковочных места, ~150 000 размеченных патчей, съёмка ноябрь 2015 — февраль 2016 в различных условиях (SUNNY/OVERCAST/RAINY).

**Конфигурации камер** (`backend/configs/camera1.csv` ... `camera9.csv`): координаты каждого парковочного места в формате `SlotId,X,Y,W,H` (пиксели в разрешении 2592×1944). Всего 320 слотов по 9 камерам.

**Данные для симуляции** (`data/day1/`): один день наблюдений, организованный по камерам. Каждая подпапка содержит последовательность JPEG-кадров.

---

## Документация

Отчёты по лабораторным работам:

- [ЛР1 — Постановка задачи и высокоуровневое проектирование](docs/lab1_report.md)
- [ЛР2 — Валидация, воспроизводимость, масштабируемость](docs/lab2_report.md)
- [ЛР3 — Моделирование, эксперименты и анализ ошибок](docs/lab3_report.md)
- [ЛР4 — Интеграция, мониторинг и контейнеризация](docs/lab4_report.md)

Ноутбук экспериментов: [notebooks/experiments.ipynb](notebooks/experiments.ipynb)

---

## Ссылки

1. Amato G. et al. "Deep learning for decentralized parking lot occupancy detection." Expert Systems with Applications, 72, 327–334, 2017.
2. CNRPark+EXT Dataset — http://cnrpark.it/
3. Ultralytics YOLO — https://github.com/ultralytics/ultralytics
4. FastAPI — https://fastapi.tiangolo.com/
5. Next.js — https://nextjs.org/