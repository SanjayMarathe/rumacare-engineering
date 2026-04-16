import asyncio
import json
import os

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from graph import graph
from models import PipelineState, ReconcileRequest

load_dotenv()

app = FastAPI(title="Reconciliation Pipeline API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/api/reconcile")
async def reconcile(request: ReconcileRequest):
    queue: asyncio.Queue = asyncio.Queue()

    initial_state: PipelineState = {
        "payer": request.payer,
        "drug": request.drug,
        "source_extractions": [],
        "conflict_analysis": None,
        "final_judgment": None,
    }

    async def run_graph():
        try:
            async for chunk in graph.astream(
                initial_state,
                stream_mode="custom",
            ):
                await queue.put(chunk)
        except Exception as e:
            await queue.put({"event": "error", "data": {"message": str(e)}})
        finally:
            await queue.put(None)  # sentinel — stream is done

    asyncio.create_task(run_graph())

    async def event_generator():
        while True:
            item = await queue.get()
            if item is None:
                yield 'data: {"event": "done"}\n\n'
                break
            yield f"data: {json.dumps(item)}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/health")
async def health():
    return {"status": "ok"}
