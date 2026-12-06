use axum::{
    Json, Router,
    extract::Query,
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
};
use serde::{Deserialize, Serialize};

#[cfg(feature = "browser-demo")]
mod browser;

#[derive(Serialize)]
struct Document {
    id: &'static str,
    title: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<Option<&'static str>>,
}

async fn documents() -> Json<[Document; 3]> {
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
    ])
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

async fn create_preferences(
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

    (StatusCode::CREATED, Json(preferences)).into_response()
}

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let app = Router::new()
        .route("/documents", get(documents))
        .route("/preferences", get(preferences).post(create_preferences))
        .route("/v1/preferences", get(preferences))
        .route("/v2/preferences", get(preferences_v2))
        .route("/health", get(|| async { "ok" }))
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
        .route("/slow", get(std::future::pending::<Json<Preferences>>));
    #[cfg(feature = "browser-demo")]
    let app = browser::serve(app);
    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:0".to_owned());
    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("http://{}", listener.local_addr()?);
    axum::serve(listener, app).await
}
