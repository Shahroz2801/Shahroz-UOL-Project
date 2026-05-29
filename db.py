"""MySQL database helper for the project."""

import os
import re

import mysql.connector
from mysql.connector import Error
from werkzeug.security import check_password_hash, generate_password_hash


def load_local_env():
    """Load a local .env file when environment variables are not already set."""
    env_path = os.path.join(os.path.dirname(__file__), ".env")
    if not os.path.exists(env_path):
        return

    with open(env_path, encoding="utf-8") as env_file:
        for line in env_file:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_local_env()

DB_CONFIG = {
    "host": os.environ.get("DB_HOST", "localhost"),
    "user": os.environ.get("DB_USER", "root"),
    "password": os.environ.get("DB_PASSWORD", ""),
    "database": os.environ.get("DB_NAME", "webapp_db"),
    "port": int(os.environ.get("DB_PORT", "3306")),
    "ssl": os.environ.get("DB_SSL", "false").lower() == "true",
    "create_database": os.environ.get("DB_CREATE_DATABASE", "false").lower() == "true",
}


def create_connection(host: str, user: str, password: str, database: str = None, port: int = None, ssl: bool = None, **_):
    """Create and return a MySQL database connection."""
    params = {
        "host": host,
        "user": user,
        "password": password,
        "port": port or DB_CONFIG["port"],
    }
    use_ssl = DB_CONFIG["ssl"] if ssl is None else ssl
    if use_ssl:
        params["ssl_disabled"] = False
    if database:
        params["database"] = database
    return mysql.connector.connect(**params)


def initialize_database():
    """Create the application database and required tables if necessary."""
    connection = None
    try:
        connection = create_connection(
            DB_CONFIG["host"],
            DB_CONFIG["user"],
            DB_CONFIG["password"],
            None if DB_CONFIG["create_database"] else DB_CONFIG["database"],
        )
        cursor = connection.cursor()
        if DB_CONFIG["create_database"]:
            cursor.execute(f"CREATE DATABASE IF NOT EXISTS `{DB_CONFIG['database']}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
            cursor.execute(f"USE `{DB_CONFIG['database']}`")
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(255) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                email VARCHAR(255) NOT NULL,
                UNIQUE KEY users_email_unique (email)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            SELECT COUNT(1)
            FROM information_schema.statistics
            WHERE table_schema = %s
              AND table_name = 'users'
              AND index_name = 'users_email_unique'
            """,
            (DB_CONFIG["database"],),
        )
        has_email_index = cursor.fetchone()[0]
        if not has_email_index:
            try:
                cursor.execute("ALTER TABLE users MODIFY email VARCHAR(255) NOT NULL")
                cursor.execute("ALTER TABLE users ADD UNIQUE KEY users_email_unique (email)")
            except Error as error:
                if error.errno != 1061:
                    print("Could not add unique email index:", error)
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS contact_messages (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                email VARCHAR(255) NOT NULL,
                message TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS orders (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NULL,
                username VARCHAR(255) NOT NULL,
                email VARCHAR(255) NOT NULL,
                customer_name VARCHAR(255) NOT NULL,
                phone VARCHAR(50) NOT NULL,
                address TEXT NOT NULL,
                city VARCHAR(255) NOT NULL,
                zip_code VARCHAR(50) NOT NULL,
                total DECIMAL(10, 2) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX orders_user_id_idx (user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS order_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                order_id INT NOT NULL,
                product_name VARCHAR(255) NOT NULL,
                price DECIMAL(10, 2) NOT NULL,
                quantity INT NOT NULL DEFAULT 1,
                FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            """
        )
        connection.commit()
        cursor.close()
    except Error as error:
        print("Database initialization error:", error)
        raise
    finally:
        if connection and connection.is_connected():
            connection.close()


def verify_user(username: str, password: str):
    """Return the user row if credentials are valid."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT id, username, password, email FROM users WHERE username = %s",
            (username,),
        )
        user = cursor.fetchone()
        if not user:
            cursor.close()
            return None

        stored_password = user.get("password") or ""
        valid_password = False
        if stored_password.startswith(("scrypt:", "pbkdf2:", "argon2:")):
            valid_password = check_password_hash(stored_password, password)
        else:
            valid_password = stored_password == password

        if not valid_password:
            cursor.close()
            return None

        if stored_password == password:
            cursor.execute(
                "UPDATE users SET password = %s WHERE id = %s",
                (generate_password_hash(password), user["id"]),
            )
            connection.commit()

        cursor.close()
        user.pop("password", None)
        return user
    except Error as error:
        print("User verification error:", error)
        return None
    finally:
        if connection and connection.is_connected():
            connection.close()


def get_user_by_email(email: str):
    """Return the user row for an email address if it exists."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT id, username, email FROM users WHERE email = %s",
            (email,),
        )
        user = cursor.fetchone()
        cursor.close()
        return user
    except Error as error:
        print("Find user by email error:", error)
        return None
    finally:
        if connection and connection.is_connected():
            connection.close()


def get_user_by_username(username: str):
    """Return the user row for a username if it exists."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT id, username, email FROM users WHERE username = %s",
            (username,),
        )
        user = cursor.fetchone()
        cursor.close()
        return user
    except Error as error:
        print("Find user by username error:", error)
        return None
    finally:
        if connection and connection.is_connected():
            connection.close()


def create_user(username: str, password: str, email: str):
    """Create a new user in the database."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        cursor = connection.cursor()
        cursor.execute(
            "INSERT INTO users (username, password, email) VALUES (%s, %s, %s)",
            (username, generate_password_hash(password), email),
        )
        connection.commit()
        cursor.close()
        return True
    except Error as error:
        if error.errno == 1062:
            return False
        print("Create user error:", error)
        raise
    finally:
        if connection and connection.is_connected():
            connection.close()


def create_google_user(name: str, email: str):
    """Create or return a user for a verified Google account."""
    existing_user = get_user_by_email(email)
    if existing_user:
        return existing_user

    username_source = name or email.split("@", 1)[0]
    base_username = re.sub(r"[^a-zA-Z0-9_]+", "_", username_source).strip("_").lower()
    if not base_username:
        base_username = "google_user"

    username = base_username
    suffix = 1
    while get_user_by_username(username):
        suffix += 1
        username = f"{base_username}_{suffix}"

    create_user(username, "__google_oauth__", email)
    return get_user_by_username(username)


def save_contact(name: str, email: str, message: str):
    """Save a contact message to the database."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        cursor = connection.cursor()
        cursor.execute(
            "INSERT INTO contact_messages (name, email, message) VALUES (%s, %s, %s)",
            (name, email, message),
        )
        connection.commit()
        cursor.close()
        return True
    except Error as error:
        print("Save contact error:", error)
        return False
    finally:
        if connection and connection.is_connected():
            connection.close()


def create_order(user_id: int | None, username: str, email: str, customer_name: str, phone: str, address: str, city: str, zip_code: str, items: list[dict]):
    """Save an order and its items to the database."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        cursor = connection.cursor()
        total = sum(float(item.get('price', 0)) * int(item.get('quantity', 1)) for item in items)
        cursor.execute(
            "INSERT INTO orders (user_id, username, email, customer_name, phone, address, city, zip_code, total) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (user_id, username, email, customer_name, phone, address, city, zip_code, total),
        )
        order_id = cursor.lastrowid
        for item in items:
            cursor.execute(
                "INSERT INTO order_items (order_id, product_name, price, quantity) VALUES (%s, %s, %s, %s)",
                (
                    order_id,
                    item.get('name', ''),
                    float(item.get('price', 0)),
                    int(item.get('quantity', 1)),
                ),
            )
        connection.commit()
        cursor.close()
        return order_id
    except Error as error:
        print("Create order error:", error)
        return None
    finally:
        if connection and connection.is_connected():
            connection.close()


def test_connection():
    """Test the MySQL connection and print the current database."""
    connection = None
    try:
        connection = create_connection(**DB_CONFIG)
        if connection.is_connected():
            cursor = connection.cursor(dictionary=True)
            cursor.execute("SELECT DATABASE() AS current_db")
            row = cursor.fetchone()
            print("Connected to MySQL database:", row.get("current_db"))
            cursor.close()
    except Error as error:
        print("MySQL connection error:", error)
        raise
    finally:
        if connection and connection.is_connected():
            connection.close()
            print("MySQL connection closed.")
