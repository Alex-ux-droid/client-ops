// Спільне для /api/mobile/*: перевірка входу (кука, ключ Claude або ключ пристрою iPhone) і відповіді.
import { NextResponse, type NextRequest } from "next/server";
import { isAuthed, SESSION_COOKIE } from "./session";

export const mobileAuthed = (req: NextRequest) => isAuthed(req.cookies.get(SESSION_COOKIE)?.value, req.headers.get("authorization"));
export const noAuth = () => NextResponse.json({ error: "Потрібен вхід" }, { status: 401 });
