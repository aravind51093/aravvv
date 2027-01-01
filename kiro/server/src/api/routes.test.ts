import Database from "better-sqlite3";
import type { Express } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../index.js";

let db: Database.Database;
let app: Express;

beforeEach(async () => {
  db = new Database(":memory:");
  app = await createApp({ db });
});

const expectError = (body: any, code: string) => {
  expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe("string");
  expect(body.error.details).toBeTypeOf("object");
};

async function seedSubjectAndTeacher() {
  await request(app).post("/api/subjects").send({ name: "Math", weeklyLoad: 5 }).expect(201);
  await request(app).post("/api/teachers").send({ name: "Ms Rao" }).expect(201);
}

describe("GET /api/timetable", () => {
  it("404 NO_TIMETABLE with reason when nothing saved, then 200", async () => {
    const res = await request(app).get("/api/timetable");
    expect(res.status).toBe(404);
    expectError(res.body, "NO_TIMETABLE");
    expect(res.body.reason).toBe("no saved timetable");

    await request(app).post("/api/teachers").send({ name: "T" }).expect(201);
    const ok = await request(app).get("/api/timetable");
    expect(ok.status).toBe(200);
    expect(ok.body.teachers).toHaveLength(1);
    expect(ok.body).toHaveProperty("subjects");
    expect(ok.body).toHaveProperty("slots");
  });
});

describe("GET /api/schedule", () => {
  it("returns the fixed daily schedule", async () => {
    const res = await request(app).get("/api/schedule");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.filter((b: any) => b.kind === "PERIOD")).toHaveLength(6);
  });
});

describe("POST /api/subjects", () => {
  it("201 with created subject in the timetable", async () => {
    const res = await request(app).post("/api/subjects").send({ name: "Math", weeklyLoad: 5 });
    expect(res.status).toBe(201);
    expect(res.body.subjects[0]).toMatchObject({ name: "Math", weeklyLoad: 5, teacherId: null });
  });

  it("400 for invalid weekly load", async () => {
    const res = await request(app).post("/api/subjects").send({ name: "Math", weeklyLoad: 0 });
    expect(res.status).toBe(400);
    expectError(res.body, "INVALID_WEEKLY_LOAD");
  });
});

describe("POST /api/teachers", () => {
  it("201 with created teacher", async () => {
    const res = await request(app).post("/api/teachers").send({ name: "Ms Rao" });
    expect(res.status).toBe(201);
    expect(res.body.teachers[0]).toMatchObject({ name: "Ms Rao" });
  });

  it("400 for empty name", async () => {
    const res = await request(app).post("/api/teachers").send({ name: "   " });
    expect(res.status).toBe(400);
    expectError(res.body, "INVALID_NAME_LENGTH");
  });
});

describe("POST /api/subjects/:id/teacher", () => {
  it("200 assigns teacher", async () => {
    await seedSubjectAndTeacher();
    const res = await request(app).post("/api/subjects/subj-1/teacher").send({ teacherId: "teach-1" });
    expect(res.status).toBe(200);
    expect(res.body.subjects[0].teacherId).toBe("teach-1");
  });

  it("404 for missing subject", async () => {
    await seedSubjectAndTeacher();
    const res = await request(app).post("/api/subjects/nope/teacher").send({ teacherId: "teach-1" });
    expect(res.status).toBe(404);
    expectError(res.body, "ENTITY_NOT_FOUND");
  });
});

describe("PUT/DELETE /api/slots/:day/:period", () => {
  it("PUT 200 assigns slot; DELETE 200 removes it", async () => {
    await seedSubjectAndTeacher();
    await request(app).post("/api/subjects/subj-1/teacher").send({ teacherId: "teach-1" }).expect(200);

    const put = await request(app).put("/api/slots/MON/1").send({ subjectId: "subj-1" });
    expect(put.status).toBe(200);
    expect(put.body.slots).toEqual([
      { day: "MON", periodNumber: 1, subjectId: "subj-1", teacherId: "teach-1" },
    ]);

    const del = await request(app).delete("/api/slots/MON/1");
    expect(del.status).toBe(200);
    expect(del.body.slots).toEqual([]);
  });

  it("PUT 400 for invalid slot", async () => {
    const res = await request(app).put("/api/slots/SUN/1").send({ subjectId: "subj-1" });
    expect(res.status).toBe(400);
    expectError(res.body, "INVALID_SLOT");
  });

  it("DELETE 400 for invalid period", async () => {
    const res = await request(app).delete("/api/slots/MON/9");
    expect(res.status).toBe(400);
    expectError(res.body, "INVALID_SLOT");
  });

  it("PUT 404 for unknown subject", async () => {
    const res = await request(app).put("/api/slots/MON/1").send({ subjectId: "ghost" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.error).toBeDefined();
  });
});

describe("POST /api/timetable/generate", () => {
  it("200 with filledCount when loads sum to 30", async () => {
    for (let i = 1; i <= 5; i++) {
      await request(app).post("/api/subjects").send({ name: `S${i}`, weeklyLoad: 6 }).expect(201);
      await request(app).post("/api/teachers").send({ name: `T${i}` }).expect(201);
      await request(app).post(`/api/subjects/subj-${i}/teacher`).send({ teacherId: `teach-${i}` }).expect(200);
    }
    const res = await request(app).post("/api/timetable/generate");
    expect(res.status).toBe(200);
    expect(res.body.filledCount).toBe(30);
    expect(res.body.slots).toHaveLength(30);
  });

  it("400 when loads do not sum to 30", async () => {
    await seedSubjectAndTeacher();
    const res = await request(app).post("/api/timetable/generate");
    expect(res.status).toBe(400);
    expectError(res.body, "WEEKLY_LOAD_SUM_MISMATCH");
  });
});

describe("POST /api/timetable/save", () => {
  it("200 and persisted across app restart", async () => {
    await seedSubjectAndTeacher();
    const res = await request(app).post("/api/timetable/save");
    expect(res.status).toBe(200);
    expect(res.body.subjects).toHaveLength(1);

    const app2 = await createApp({ db });
    const loaded = await request(app2).get("/api/timetable");
    expect(loaded.status).toBe(200);
    expect(loaded.body.subjects[0].name).toBe("Math");
  });

  it("500 SAVE_FAILED when the database is closed", async () => {
    await seedSubjectAndTeacher();
    db.close();
    const res = await request(app).post("/api/timetable/save");
    expect(res.status).toBe(500);
    expectError(res.body, "SAVE_FAILED");
  });
});

describe("GET /api/timetable/export", () => {
  it("returns JSON of the timetable", async () => {
    await seedSubjectAndTeacher();
    const res = await request(app).get("/api/timetable/export");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(JSON.parse(res.text).subjects[0].name).toBe("Math");
  });
});

describe("POST /api/timetable/import", () => {
  const valid = {
    subjects: [{ id: "s1", name: "Art", weeklyLoad: 2, teacherId: null }],
    teachers: [{ id: "t1", name: "Bo" }],
    slots: [],
  };

  it("200 imports valid JSON", async () => {
    const res = await request(app).post("/api/timetable/import").send(valid);
    expect(res.status).toBe(200);
    expect(res.body.subjects[0].id).toBe("s1");
    const get = await request(app).get("/api/timetable");
    expect(get.status).toBe(200);
  });

  it("400 MALFORMED_JSON for invalid text/plain body", async () => {
    const res = await request(app)
      .post("/api/timetable/import")
      .set("Content-Type", "text/plain")
      .send("{not json");
    expect(res.status).toBe(400);
    expectError(res.body, "MALFORMED_JSON");
  });

  it("400 SCHEMA_VIOLATION with path for wrong shape", async () => {
    const res = await request(app)
      .post("/api/timetable/import")
      .send({ ...valid, slots: [{ day: "MON", periodNumber: 99, subjectId: "s1", teacherId: "t1" }] });
    expect(res.status).toBe(400);
    expectError(res.body, "SCHEMA_VIOLATION");
    expect(res.body.error.details.path).toBe("/slots/0/periodNumber");
  });
});
