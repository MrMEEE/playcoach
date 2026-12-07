#!/bin/bash
# S2I entrypoint (sclorg python images run app.sh by default).
exec python -m uvicorn app.main:app --host 0.0.0.0 --port 8080
