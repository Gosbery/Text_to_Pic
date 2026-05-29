"""美化 API 路由 —— 接收 PNG 文件，返回美化后的 PNG。"""

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from app.services.beautify_service import beautify_png

app = FastAPI(title="图生图美化", version="0.1.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/beautify")
async def beautify(file: UploadFile = File(...), sign_type: str = Form(...)):
    """上传 PNG 并返回美化后的 PNG。

    Args:
        file: 原始 PNG 文件。
        sign_type: 标牌类型（banner / entrance_stand）。

    Returns:
        image/png 美化后的图片。失败时降级返回原始图片。
    """
    if not file.content_type or "image" not in file.content_type:
        raise HTTPException(status_code=400, detail="请上传图片文件")

    try:
        png_bytes = await file.read()
        result = beautify_png(png_bytes, sign_type)
        return Response(content=result, media_type="image/png")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"美化失败: {exc}")
