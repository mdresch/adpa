import { TemplateRepository } from '../TemplateRepository';

describe('TemplateRepository', () => {
  it('normalizes JSONB update values before sending them to Postgres', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ id: 'template-1' }] });
    const repository = new TemplateRepository({ query } as any);

    await repository.update('template-1', {
      content: '{"blocks":[]}',
      variables: [{ name: 'projectName', type: 'text' }],
      template_paragraphs: '',
      gkg_context_strategy: null,
    });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];

    expect(sql).toContain('UPDATE templates SET');
    expect(params).toEqual([
      'template-1',
      '{"blocks":[]}',
      JSON.stringify([{ name: 'projectName', type: 'text' }]),
      null,
      null,
    ]);
  });

  it('persists context_injection_config, gkg_context_strategy, and prompt_version on create', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [{ id: 'tpl-1' }] });
    const repository = new TemplateRepository({ query } as any);

    await repository.create({
      id: 'tpl-1',
      name: 'Governed Template',
      description: 'Desc',
      framework: 'PMBOK 7',
      category: 'Planning',
      content: { sections: [] },
      variables: [],
      is_public: false,
      template_scope: 'user',
      company_id: null,
      is_read_only: false,
      created_by: 'user-1',
      system_prompt: 'Be rigorous',
      prompt_build_up: { version: 2 },
      template_paragraphs: [{ section_name: 'Intro', order: 1 }],
      context_injection_config: { enabled: true },
      gkg_context_strategy: { profile: 'charter_light' },
      prompt_version: 3,
    });

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('context_injection_config');
    expect(sql).toContain('gkg_context_strategy');
    expect(sql).toContain('prompt_version');
    expect(params.slice(-3)).toEqual([
      JSON.stringify({ enabled: true }),
      JSON.stringify({ profile: 'charter_light' }),
      3,
    ]);
  });

  it('parameterizes days interval in findUsageTrends', async () => {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const repository = new TemplateRepository({ query } as any);

    await repository.findUsageTrends('tpl-1', 14);

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("($2 * INTERVAL '1 day')");
    expect(sql).not.toContain('14 days');
    expect(params).toEqual(['tpl-1', 14]);
  });
});
