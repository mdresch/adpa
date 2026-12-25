import express from "express"
import request from "supertest"

const query = jest.fn()

jest.mock("../../../database/connection", () => ({
  pool: { query: (...args: unknown[]) => query(...args) },
}))

import analyticsRoutes from "../../../routes/analyticsRoutes"

describe("analytics routes", () => {
  const app = express().use("/api/analytics", analyticsRoutes)

  beforeEach(() => query.mockReset())

  it.each([
    "/rag",
    "/rag/errors",
    "/rag/performance",
    "/rag/timeseries",
    "/pmbok8-domains/3b4f0455-78ba-4b31-836c-5f57ef6cf533",
  ])("requires a login for %s", async (path) => {
    const response = await request(app).get(`/api/analytics${path}`)

    expect(response.status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })
})
