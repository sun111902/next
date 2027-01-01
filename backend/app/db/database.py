import logging

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

logger = logging.getLogger("uvicorn.error")

# PostgreSQL(Neon) 연결이 끊겼을 때 무한정 기다리지 않도록 하는 제한 시간.
# 이 값이 없으면 끊긴 연결을 기다리는 요청이 서버 스레드를 모두 차지해 사이트 전체가 502로 멈춘다.
POSTGRES_CONNECT_ARGS = {
    "connect_timeout": 10,  # 새 연결: 최대 10초
    "tcp_user_timeout": 10000,  # 보낸 데이터에 응답이 없으면 10초 뒤 포기 (ms)
    "keepalives": 1,
    "keepalives_idle": 10,
    "keepalives_interval": 5,
    "keepalives_count": 2,
    "prepare_threshold": None,  # Neon 풀러(-pooler) 주소와 함께 써도 안전하도록 비활성화
}


@event.listens_for(Engine, "do_connect")
def _apply_postgres_timeouts(dialect, _conn_rec, _cargs, cparams):
    """메인 DB와 개별 앱 DB의 모든 PostgreSQL 엔진에 같은 제한 시간을 적용한다."""
    if dialect.name == "postgresql" and dialect.driver == "psycopg":
        for key, value in POSTGRES_CONNECT_ARGS.items():
            cparams.setdefault(key, value)


@event.listens_for(Engine, "handle_error")
def _discard_out_of_sync_connection(context):
    """응답 순서가 꼬인 연결("received 2 results from command ...")은 재사용하지 않고 버린다."""
    message = str(context.original_exception)
    if "received" in message and "results from command" in message:
        context.is_disconnect = True


class Base(DeclarativeBase):
    pass


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs (e.g. Neon/Render postgres://) to SQLAlchemy psycopg v3."""
    url = (database_url or "").strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


def _build_engine(database_url: str):
    normalized_url = normalize_database_url(database_url)
    is_sqlite = normalized_url.startswith("sqlite")
    is_sqlite_memory = is_sqlite and (
        ":memory:" in normalized_url or normalized_url in ("sqlite://", "sqlite:///")
    )
    connect_args = (
        {"check_same_thread": False, "timeout": 30}
        if is_sqlite
        else {}
    )
    engine_kwargs: dict = {
        "connect_args": connect_args,
        "pool_pre_ping": not is_sqlite,
    }
    if is_sqlite and not is_sqlite_memory:
        engine_kwargs["poolclass"] = NullPool
    elif not is_sqlite:
        engine_kwargs["pool_size"] = 10
        engine_kwargs["max_overflow"] = 20
        engine_kwargs["pool_recycle"] = 300
        engine_kwargs["pool_timeout"] = 10

    eng = create_engine(normalized_url, **engine_kwargs)
    if is_sqlite:
        @event.listens_for(eng, "connect")
        def set_sqlite_pragma(dbapi_connection, connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA busy_timeout=30000")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()
    return eng


settings = get_settings()
engine = _build_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        try:
            db.close()
        except Exception as exc:  # noqa: BLE001 - 정리 실패가 요청 오류로 번지지 않게 한다
            logger.warning("DB 연결 정리 실패, 연결을 버립니다: %s", type(exc).__name__)
            db.invalidate()
