import fs from 'fs'
import os from 'os'
import path from 'path'
import express from 'express'
import request from 'supertest'

jest.mock('../modules/documentGenerator/service', () => ({ documentGeneratorService: {} }))

import { documentGeneratorController } from '../modules/documentGenerator/controller'

describe('document download path handling', () => {
  const originalOutputDir = process.env.DOCUMENT_OUTPUT_DIR
  let root: string
  const app = express()
  app.get('/download/:filename', (req, res) => documentGeneratorController.downloadDocument(req, res))

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'adpa-download-'))
    fs.mkdirSync(path.join(root, 'out'))
    fs.writeFileSync(path.join(root, 'outside.txt'), 'OUTSIDE')
    fs.writeFileSync(path.join(root, 'out', 'my report.md'), 'REPORT')
    process.env.DOCUMENT_OUTPUT_DIR = path.join(root, 'out')
  })

  afterAll(() => {
    if (originalOutputDir === undefined) delete process.env.DOCUMENT_OUTPUT_DIR
    else process.env.DOCUMENT_OUTPUT_DIR = originalOutputDir
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('serves a file from the output directory', async () => {
    const res = await request(app).get('/download/my%20report.md')
    expect(res.status).toBe(200)
    expect(res.text).toBe('REPORT')
  })

  it.each(['..%2Foutside.txt', '%252e%252e%252foutside.txt'])('does not serve %s', async (name) => {
    const res = await request(app).get(`/download/${name}`)
    expect([400, 404]).toContain(res.status)
    expect(res.text).not.toContain('OUTSIDE')
  })
})
