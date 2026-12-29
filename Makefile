.PHONY: run test test-live lint openapi

PYTHON ?= .venv/bin/python
RUFF ?= /workspace/quant-env/bin/ruff

run:
	$(PYTHON) -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload

test:
	$(PYTHON) -m pytest

test-live:
	$(PYTHON) -m pytest -m live -v

lint:
	$(RUFF) check backend tests

openapi:
	$(PYTHON) -c "import json; from backend.main import app; open('backend/openapi.json','w').write(json.dumps(app.openapi(), indent=2) + '\n')"
