PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email_encrypted TEXT NOT NULL,
    email_hash TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    is_over_18 INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL,
    username_change_locked_until DATETIME DEFAULT NULL,
    dark_mode INTEGER NOT NULL DEFAULT 0 CHECK (dark_mode IN (0, 1))
);

CREATE TABLE IF NOT EXISTS cards (
    file TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    visible INTEGER NOT NULL DEFAULT 1,
    is_new INTEGER NOT NULL DEFAULT 0,
    new_since DATETIME,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS card_links (
    card_file TEXT PRIMARY KEY,
    historia TEXT,
    mapa TEXT,
    FOREIGN KEY(card_file) REFERENCES cards(file) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stories (
    card_file TEXT PRIMARY KEY,
    slug TEXT UNIQUE,
    content TEXT NOT NULL,
    draft_content TEXT,
    published_content TEXT,
    hero_image TEXT,
    draft_hero_image TEXT,
    status TEXT NOT NULL DEFAULT 'published',
    scheduled_at DATETIME,
    updated_at DATETIME,
    FOREIGN KEY(card_file) REFERENCES cards(file) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS story_pdfs (
    card_file TEXT PRIMARY KEY,
    stored_filename TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    uploaded_at DATETIME NOT NULL,
    FOREIGN KEY(card_file) REFERENCES cards(file) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reading_progress (
    user_id TEXT NOT NULL,
    card_file TEXT NOT NULL,
    line INTEGER NOT NULL CHECK (line >= 0),
    text_offset INTEGER NOT NULL DEFAULT 0 CHECK (text_offset >= 0),
    PRIMARY KEY (user_id, card_file),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (card_file) REFERENCES stories(card_file) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS partners (
    file TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    descricao TEXT,
    site TEXT,
    instagram TEXT,
    twitter TEXT,
    discord TEXT,
    email TEXT,
    logo_image TEXT,
    background_image TEXT
);

CREATE TABLE IF NOT EXISTS news (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    subtitle TEXT,
    text TEXT NOT NULL,
    image TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    button_text TEXT,
    button_type TEXT,
    button_target TEXT,
    button_url TEXT
);

CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    card_id TEXT NOT NULL,
    username TEXT NOT NULL,
    comment TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    FOREIGN KEY(card_id) REFERENCES cards(file) ON DELETE CASCADE,
    UNIQUE(card_id, username)
);

CREATE TABLE IF NOT EXISTS likes (
    card_file TEXT NOT NULL,
    username TEXT NOT NULL,
    created_at DATETIME NOT NULL,
    PRIMARY KEY(card_file, username),
    FOREIGN KEY(card_file) REFERENCES cards(file) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT DEFAULT NULL,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
