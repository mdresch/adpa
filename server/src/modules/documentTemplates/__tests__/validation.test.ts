import { templateValidationSchemas } from '../validation'

describe('document template validation', () => {
  it('accepts prompt_version on create and update payloads', () => {
    const createResult = templateValidationSchemas.createTemplate.validate({
      name: 'Business Case',
      framework: 'BABOK v3',
      content: { blocks: [] },
      prompt_version: 3,
    })

    const updateResult = templateValidationSchemas.updateTemplate.validate({
      prompt_version: 4,
    })

    expect(createResult.error).toBeUndefined()
    expect(updateResult.error).toBeUndefined()
  })

  it('accepts gkg_context_strategy, empty system_prompt, and all live/UI frameworks', () => {
    for (const framework of ['PMBOK', 'PMBOK 7', 'BABOK', 'BABOK v3', 'DMBOK', 'DMBOK 2.0', 'Construction', 'Design Thinking']) {
      const res = templateValidationSchemas.createTemplate.validate({
        name: `${framework} Template`,
        framework,
        content: { sections: [] },
        system_prompt: '',
        gkg_context_strategy: {
          profile: 'charter_light',
          scope: 'same_project_top_docs',
          maxDocuments: 5,
          traceableOnly: true,
        },
      })
      expect(res.error).toBeUndefined()
    }
  })

  it('validates v1 template payloads including quality_threshold and template_scope', () => {
    const res = templateValidationSchemas.updateTemplateV1.validate({
      name: 'Updated Template',
      framework: 'PMBOK 7',
      template_scope: 'company',
      quality_threshold: 0.85,
      prompt_version: 2,
      gkg_context_strategy: null,
      variables: [
        { name: 'project_name', type: 'textarea', required: true, default_value: 'Demo' },
      ],
    })
    expect(res.error).toBeUndefined()
  })
})
