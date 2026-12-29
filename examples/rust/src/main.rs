use axum::{
    Json, Router,
    body::Body,
    extract::{Path, Query},
    http::{
        HeaderMap, HeaderValue, StatusCode,
        header::{AUTHORIZATION, CONTENT_TYPE},
    },
    response::{IntoResponse, Response},
    routing::{delete, get, head},
};
use futures_util::{StreamExt, stream};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, convert::Infallible, time::Duration};

#[cfg(feature = "browser-demo")]
mod browser;

#[derive(Serialize)]
struct Document {
    id: &'static str,
    title: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<Option<&'static str>>,
}

async fn documents() -> impl IntoResponse {
    (
        [("etag", "\"docs-v1\""), ("cache-control", "max-age=60")],
        Json([
            Document {
                id: "42",
                title: "Guide",
                summary: Some(Some("Intro")),
            },
            Document {
                id: "9007199254740993",
                title: "Large ID",
                summary: Some(None),
            },
            Document {
                id: "43",
                title: "Draft",
                summary: None,
            },
        ]),
    )
}

async fn document_cache_headers(Path(variant): Path<String>) -> Response {
    match variant.as_str() {
        "missing" => StatusCode::OK.into_response(),
        "mixed" => (StatusCode::OK, [("cache-control", "max-age=0")]).into_response(),
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

const DOCUMENT_IDS: [u64; 3] = [
    9_007_199_254_740_991,
    9_007_199_254_740_992,
    9_007_199_254_740_993,
];

#[derive(Serialize)]
struct DocumentId<T> {
    id: T,
}

async fn document_ids() -> impl IntoResponse {
    Json(DOCUMENT_IDS.map(|id| DocumentId { id: id.to_string() }))
}

async fn numeric_document_ids() -> impl IntoResponse {
    Json(DOCUMENT_IDS.map(|id| DocumentId { id }))
}

async fn delete_document() -> impl IntoResponse {
    (StatusCode::NO_CONTENT, [("cache-control", "no-store")])
}

#[derive(Deserialize)]
struct DocumentPatch {
    #[serde(default, deserialize_with = "present_summary")]
    summary: Option<Option<String>>,
}

fn present_summary<'de, D>(deserializer: D) -> Result<Option<Option<String>>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    Option::deserialize(deserializer).map(Some)
}

#[derive(Serialize)]
struct DocumentPatchResult {
    summary: Option<String>,
}

async fn patch_document(Json(patch): Json<DocumentPatch>) -> Json<DocumentPatchResult> {
    Json(DocumentPatchResult {
        summary: patch.summary.unwrap_or_else(|| Some("Intro".to_owned())),
    })
}

#[derive(Deserialize)]
struct PreferencesQuery {
    rename_field: Option<bool>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Preferences<T = &'static str> {
    locale: T,
    email_notifications: bool,
}

#[derive(Serialize)]
struct RenamedPreferences {
    locale: &'static str,
    email_notifications: bool,
}

const DEFAULT_PREFERENCES: Preferences = Preferences {
    locale: "ko-KR",
    email_notifications: false,
};

// Gzip-compressed JSON string containing "한글 😀" repeated 24 times.
const GZIP_JSON: &[u8] = &[
    0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x02, 0xff, 0x53, 0x7a, 0x3b, 0x75, 0xce, 0xab,
    0x1d, 0x0d, 0x0a, 0x1f, 0xe6, 0xcf, 0x68, 0x18, 0xd1, 0x4c, 0x25, 0x00, 0x80, 0xc4, 0xb0, 0x58,
    0x0a, 0x01, 0x00, 0x00,
];

async fn preferences(Query(query): Query<PreferencesQuery>) -> Response {
    if query.rename_field == Some(true) {
        Json(RenamedPreferences {
            locale: DEFAULT_PREFERENCES.locale,
            email_notifications: DEFAULT_PREFERENCES.email_notifications,
        })
        .into_response()
    } else {
        Json(DEFAULT_PREFERENCES).into_response()
    }
}

#[derive(Serialize)]
struct PreferencesV2 {
    #[serde(flatten)]
    preferences: Preferences,
    theme: &'static str,
}

async fn preferences_v2(query: Query<PreferencesQuery>) -> Response {
    if query.rename_field == Some(true) {
        return preferences(query).await;
    }

    Json(PreferencesV2 {
        preferences: DEFAULT_PREFERENCES,
        theme: "system",
    })
    .into_response()
}

#[derive(Serialize)]
struct PreferenceProblem {
    code: &'static str,
}

#[derive(Deserialize)]
struct TodosQuery {
    view: String,
}

async fn unavailable_todos(Query(query): Query<TodosQuery>) -> StatusCode {
    match query.view.as_str() {
        "compact" | "full" => StatusCode::SERVICE_UNAVAILABLE,
        _ => StatusCode::BAD_REQUEST,
    }
}

#[derive(Serialize)]
struct AuthenticatedTodo {
    id: String,
    completed: bool,
}

async fn authenticated_todo(Path(id): Path<String>, headers: HeaderMap) -> Response {
    if headers
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        != Some("Bearer auth-contract-example-token")
    {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    Json(AuthenticatedTodo {
        id,
        completed: false,
    })
    .into_response()
}

#[derive(Serialize)]
#[serde(untagged)]
enum Completion {
    Boolean(bool),
    Text(&'static str),
    Null,
}

#[derive(Serialize)]
struct SchemaTodo {
    id: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    completed: Option<Completion>,
    #[serde(skip_serializing_if = "Option::is_none")]
    is_completed: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    priority: Option<u8>,
}

#[derive(Serialize)]
struct SchemaTodos {
    todos: [SchemaTodo; 2],
}

#[derive(Serialize)]
struct SchemaReportFixture {
    flags: BTreeMap<&'static str, &'static str>,
    todos: [BTreeMap<&'static str, &'static str>; 2],
}

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
enum TodoState {
    InProgress,
}

#[derive(Serialize)]
struct TodoMetadata {
    state: TodoState,
    note: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    label: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WireTodo {
    todo_id: String,
    #[serde(flatten)]
    metadata: TodoMetadata,
}

async fn wire_todo() -> Json<WireTodo> {
    Json(WireTodo {
        todo_id: u64::MAX.to_string(),
        metadata: TodoMetadata {
            state: TodoState::InProgress,
            note: None,
            label: None,
        },
    })
}

async fn schema_todos(Path(example): Path<String>) -> Response {
    if example == "multiple-issues" {
        #[derive(Serialize)]
        struct Row {
            id: u32,
            title: Option<&'static str>,
            completed: Completion,
        }
        let rows = [
            Row {
                id: 1,
                title: Some("First"),
                completed: Completion::Boolean(true),
            },
            Row {
                id: 1,
                title: None,
                completed: Completion::Text("false"),
            },
        ];
        return Json(BTreeMap::from([("todos", rows)])).into_response();
    }
    if example == "record-report-fixture" {
        return Json(SchemaReportFixture {
            flags: BTreeMap::from([("schemaLogDynamicKeyFixture", "schema-log-body-fixture")]),
            todos: [
                BTreeMap::from([("completed", "invalid")]),
                BTreeMap::from([("completed", "invalid")]),
            ],
        })
        .into_response();
    }

    let (completed, is_completed, priority) = match example.as_str() {
        "baseline" | "duplicate-id" => (Some(Completion::Boolean(false)), None, None),
        "additive" => (Some(Completion::Boolean(false)), None, Some(0)),
        "renamed" => (None, Some(false), None),
        "string-completed" => (Some(Completion::Text("false")), None, None),
        "null-completed" => (Some(Completion::Null), None, None),
        "missing-completed" => (None, None, None),
        "report-fixture" => (
            Some(Completion::Text("schema-log-body-fixture")),
            None,
            None,
        ),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };

    Json(SchemaTodos {
        todos: [
            SchemaTodo {
                id: 1,
                completed: Some(Completion::Boolean(true)),
                is_completed: None,
                priority,
            },
            SchemaTodo {
                id: if example == "duplicate-id" { 1 } else { 2 },
                completed,
                is_completed,
                priority,
            },
        ],
    })
    .into_response()
}

async fn content_type_response(Path(example): Path<String>) -> Response {
    let values: &[&str] = match example.as_str() {
        "mixed" => &["application/json; charset=utf-8", "text/plain"],
        "identical" => &[
            "application/json; charset=utf-8",
            "application/json; charset=utf-8",
        ],
        "after-quoted" => &[r#"application/json; profile="a,b""#, "text/plain"],
        "quoted" => &[r#"application/json; profile="a,b""#],
        "escaped" => &[r#"application/json; profile="a\",b""#],
        "missing-value" => &["application/json; charset"],
        "empty-value" => &["application/json; charset="],
        "after-value" => &[r#"application/json; profile="a,b" trailing"#],
        "parameters" => &[r#"application/json ; charset=utf-8; ; profile="a;b,c";"#],
        _ => return StatusCode::NOT_FOUND.into_response(),
    };

    let mut response = Json(PreferenceProblem {
        code: "content_type_example",
    })
    .into_response();
    let headers = response.headers_mut();
    headers.remove(CONTENT_TYPE);
    for value in values {
        headers.append(CONTENT_TYPE, HeaderValue::from_static(value));
    }
    response
}

#[derive(Deserialize)]
struct CreatePreferencesQuery {
    omit_location: Option<bool>,
    location_with_query: Option<bool>,
}

async fn create_preferences(
    Query(query): Query<CreatePreferencesQuery>,
    headers: HeaderMap,
    Json(preferences): Json<Preferences<String>>,
) -> Response {
    if headers
        .get("x-contract-client")
        .and_then(|value| value.to_str().ok())
        != Some("typescript")
    {
        return (
            StatusCode::UNPROCESSABLE_ENTITY,
            [("content-type", "application/problem+json")],
            Json(PreferenceProblem {
                code: "missing_client",
            }),
        )
            .into_response();
    }

    let mut response = (StatusCode::CREATED, Json(preferences)).into_response();
    if query.omit_location != Some(true) {
        let location = if query.location_with_query == Some(true) {
            "/preferences?token=fixture-actual-location-value"
        } else {
            "/preferences"
        };
        response
            .headers_mut()
            .insert("location", HeaderValue::from_static(location));
    }
    response
}

fn stalled_body() -> Body {
    Body::from_stream(stream::pending::<Result<&'static str, Infallible>>())
}

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let preferences_route = match std::env::var("PREFERENCES_VERSION").as_deref() {
        Ok("v1") | Err(std::env::VarError::NotPresent) => get(preferences),
        Ok("v2") => get(preferences_v2),
        _ => {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidInput,
                "PREFERENCES_VERSION must be v1 or v2",
            ));
        }
    };
    let app = Router::new()
        .route("/documents", get(documents))
        .route(
            "/documents/cache-headers/{variant}",
            head(document_cache_headers),
        )
        .route("/documents/ids", get(document_ids))
        .route("/documents/ids/numeric", get(numeric_document_ids))
        .route(
            "/documents/42",
            delete(delete_document).patch(patch_document),
        )
        .route("/preferences", preferences_route.post(create_preferences))
        .route("/v1/preferences", get(preferences))
        .route("/v2/preferences", get(preferences_v2))
        .route("/health", get(|| async { "ok" }))
        .route("/todos", get(unavailable_todos))
        .route("/todos/{id}", get(authenticated_todo))
        .route("/todos/wire", get(wire_todo))
        .route("/todos/schema/{example}", get(schema_todos))
        .route("/content-type/{example}", get(content_type_response))
        .route(
            "/vendor-json",
            get(|| async {
                (
                    [(
                        "content-type",
                        "application/vnd.acme!#$&^problem+json; charset=utf-8",
                    )],
                    Json(PreferenceProblem {
                        code: "vendor_example",
                    }),
                )
            }),
        )
        .route(
            "/empty-response",
            get(|| async { (StatusCode::OK, [("content-length", "0")]) }),
        )
        .route(
            "/corrupt-response",
            get(|| async {
                (
                    [
                        ("content-type", "application/json"),
                        ("content-encoding", "gzip"),
                    ],
                    "{}",
                )
            }),
        )
        .route("/unicode-response", get(|| async { Json("한글 😀 �") }))
        .route(
            "/invalid-json",
            get(|| async { ([("content-type", "application/json")], r#"{"todos":"#) }),
        )
        .route(
            "/gzip-response",
            get(|| async {
                (
                    [
                        ("content-type", "application/json"),
                        ("content-encoding", "gzip"),
                    ],
                    GZIP_JSON,
                )
            }),
        )
        .route(
            "/invalid-utf8",
            get(|| async {
                (
                    [("content-type", "application/json")],
                    b"\"bad \xc3(\"".as_slice(),
                )
            }),
        )
        .route("/slow", get(std::future::pending::<Json<Preferences>>))
        .route(
            "/oversized-stream",
            get(|| async {
                let body = stream::iter([Ok::<_, Infallible>("\"12345678"), Ok("abcdefgh")])
                    .chain(stream::pending());
                (
                    [("content-type", "application/json")],
                    Body::from_stream(body),
                )
            }),
        )
        .route(
            "/stalled-response",
            get(|| async { ([("content-type", "application/json")], stalled_body()) }),
        )
        .route(
            "/stalled-status",
            get(|| async { (StatusCode::BAD_GATEWAY, stalled_body()) }),
        )
        .route(
            "/stalled-media-type",
            get(|| async { ([("content-type", "text/plain")], stalled_body()) }),
        )
        .route(
            "/delayed-response",
            get(|| async {
                let body = stream::once(async {
                    tokio::time::sleep(Duration::from_secs(5)).await;
                    Ok::<_, Infallible>("null")
                });
                (
                    [("content-type", "application/json")],
                    Body::from_stream(body),
                )
            }),
        );
    #[cfg(feature = "browser-demo")]
    let app = browser::serve(app);
    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:0".to_owned());
    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("http://{}", listener.local_addr()?);
    axum::serve(listener, app).await
}
