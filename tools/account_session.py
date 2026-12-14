from flask import session

from tools.db.users import get_user_by_username, get_user_profile


def current_account():
    if "user_id" in session:
        return get_user_profile(session["user_id"])
    if session.get("username"):
        return get_user_by_username(session["username"], profile_only=True)
    return None
