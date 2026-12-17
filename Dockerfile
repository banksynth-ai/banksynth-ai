# Image de l'API (M3). Le modèle est copié depuis artifacts/ ; aucune donnée BAF n'est embarquée.
FROM python:3.12-slim

# libgomp1 : bibliothèque OpenMP exigée par LightGBM
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# Versions exactes : la même image peut être reconstruite plus tard.
COPY requirements-api.lock.txt .
RUN pip install --no-cache-dir -r requirements-api.lock.txt

COPY src ./src
COPY api ./api
COPY configs ./configs
COPY artifacts ./artifacts

RUN useradd --create-home --uid 10001 banksynth \
    && mkdir -p data/synthetic && chown -R banksynth data
USER banksynth
ENV PYTHONPATH=/app/src:/app PYTHONUNBUFFERED=1

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=3 \
    CMD ["python", "-c", "import urllib.request as u; u.urlopen('http://localhost:8000/health', timeout=4)"]

# Un seul processus : latences, dérive et disjoncteurs sont gardés en mémoire.
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
