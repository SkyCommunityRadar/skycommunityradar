import asyncio
from contextlib import asynccontextmanager
from urllib.parse import urlparse
from fastapi import FastAPI, APIRouter, Request
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# A short / missing JWT secret would let anyone forge a session: refuse to start rather than run unsafely.
if len(os.environ.get("JWT_SECRET", "")) < 32:
    raise RuntimeError("JWT_SECRET manquant ou trop court (32 caractères minimum) : le serveur refuse de démarrer.")

# MongoDB connection
from lib.db import client, ensure_indexes  # noqa: E402
from lib.engine import utcnow  # noqa: E402
from lib.atc_levels import recount_sessions  # noqa: E402
from lib.hours import mark_old_control  # noqa: E402
from lib.ticker import run_forever  # noqa: E402
from lib import atc_time, badges, credits_reset, dm  # noqa: E402
from lib.discord_roles import refresh_access  # noqa: E402
from lib.security import MAX_BODY_BYTES, check_rate  # noqa: E402
from routers import admin, airports, auth, flights, leaderboard, simbrief, strips, atc, cron, discord, community, planning, activity, bot, absences, reports, site, training, notepad, companies, shop, meetings  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    await credits_reset.run()  # once: credits back to zero, before anything can earn or spend
    await credits_reset.give_back()  # once: the credits of the badges already won, with the figures of today
    await mark_old_control()  # once: old flights known as controlled by the journal only, before any badge or ranking
    await badges.take_back()  # once: badges given for flights without a controller are to be won again
    await atc_time.rebuild()  # once: past sessions of the controllers, those that controlled a flight
    app.state.index_task = asyncio.create_task(ensure_indexes())  # background: a big index build must not block boot
    app.state.engine_task = asyncio.create_task(run_forever())
    app.state.sessions_task = asyncio.create_task(recount_sessions())  # once: past sessions, for the ATC levels
    app.state.dm_task = asyncio.create_task(dm.run_forever())  # MP Discord (lib/dm)
    app.state.access_task = asyncio.create_task(refresh_access())  # once: roles added to the site since the last start
    yield
    app.state.engine_task.cancel()
    app.state.dm_task.cancel()
    client.close()


logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

app = FastAPI(lifespan=lifespan, title="SkyCommunity Radar API", docs_url=None, redoc_url=None, openapi_url=None)

api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "SkyCommunity Radar API", "server_time": utcnow().isoformat()}


@api_router.get("/health")
async def health():
    return {"ok": True, "server_time": utcnow().isoformat()}


for module in (auth, flights, simbrief, airports, admin, leaderboard, strips, atc, cron, discord, community, planning, activity, bot, absences, reports, site, training, notepad, companies, shop, meetings):
    api_router.include_router(module.router)

# The frontend calls /api on its own origin, so CORS is only needed for explicitly listed extra origins.
# A wildcard is never combined with credentials (it would let any website act as the logged-in user).
_origins = [o.strip() for o in os.environ.get('CORS_ORIGINS', '').split(',') if o.strip() and o.strip() != '*']
app.add_middleware(
    CORSMiddleware,
    allow_credentials=bool(_origins),
    allow_origins=_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


_LOCAL = ("localhost", "127.0.0.1", "[::1]", "testserver")


@app.middleware("http")
async def security_guard(request: Request, call_next):
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    # 1. size: no legitimate request is bigger than a few kB (protects memory against oversized uploads)
    try:
        size = int(request.headers.get("content-length") or 0)
    except ValueError:
        size = MAX_BODY_BYTES + 1
    if size > MAX_BODY_BYTES:
        return JSONResponse({"detail": "Requête trop volumineuse."}, status_code=413)
    if "chunked" in request.headers.get("transfer-encoding", "").lower():  # no announced size: the limit could not apply
        return JSONResponse({"detail": "Taille de la requête requise."}, status_code=411)
    # 2. flood / spam / brute force: per-IP request limits (lib/security.RULES)
    limited = check_rate(request)
    if limited:
        rule, wait = limited
        logger.warning("Limite de requêtes atteinte (%s) pour %s sur %s", rule, request.client.host if request.client else "?", request.url.path)
        return JSONResponse({"detail": f"Trop de requêtes : réessayez dans {wait} s."}, status_code=429,
                            headers={"Retry-After": str(wait)})
    # 3. CSRF defence: a state-changing request carrying a foreign Origin is refused (localhost origins are only
    #    accepted when the server itself is reached on localhost, i.e. in local development).
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        if origin:
            netloc = urlparse(origin).netloc
            local_dev = netloc.rsplit(":", 1)[0] in _LOCAL and host.rsplit(":", 1)[0] in _LOCAL
            if netloc != host and origin not in _origins and not local_dev:
                return JSONResponse({"detail": "Origine de la requête refusée."}, status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=(), payment=()"
    response.headers["X-Frame-Options"] = "DENY"  # no clickjacking: the site cannot be shown inside another site
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")  # only the pictures say otherwise
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    proto = request.headers.get("x-forwarded-proto", request.url.scheme).split(",")[0].strip()
    if proto == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


# Include the router in the main app (keep last)
app.include_router(api_router)

# ---- Site compilé servi par le backend (un seul port à exposer : idéal pour un Cloudflare Tunnel / hébergement simple) ----
# Actif seulement si `frontend/dist` existe (npm run build). Sans lui, le frontend reste servi par Vite / nginx.
DIST_DIR = (ROOT_DIR.parent / "frontend" / "dist").resolve()
if (DIST_DIR / "index.html").is_file():
    from fastapi import HTTPException
    from fastapi.responses import FileResponse

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_frontend(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        target = (DIST_DIR / full_path).resolve()
        if full_path and target.is_file() and DIST_DIR in target.parents:
            f = target
        else:
            f = DIST_DIR / "index.html"  # route React (SPA)
        headers = {}
        if f.name in ("index.html", "sw.js", "offline.html", "manifest.webmanifest"):
            headers["Cache-Control"] = "no-cache"
        elif "assets" in f.parts:
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return FileResponse(f, headers=headers)