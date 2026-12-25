"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Skeleton, SkeletonLine } from "@/components/ui/skeleton"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { FileText, Plus, Edit, Copy, Archive, Download, Upload, Search, Filter, Minus, Wand2, Brain, Sparkles, Eye, Network, Activity } from "lucide-react"
import { toast } from '@/lib/notify'
import { apiClient, Template } from "@/lib/api"
import {
  buildTemplateDialogPayload,
  getTemplatePromptVersionValue,
  type TemplateParagraph,
} from "@/lib/templates/templateDialogPayload"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

// System prompt suggestions based on framework
const getSystemPromptSuggestions = (framework: string): string[] => {
  const suggestions: Record<string, string[]> = {
    'BABOK v3': [
      'You are an expert business analyst specializing in BABOK v3 methodology. Your role is to help create comprehensive business requirements documents that are clear, actionable, and aligned with industry best practices. Focus on stakeholder needs, business value, and technical feasibility. Ensure all requirements are SMART (Specific, Measurable, Achievable, Relevant, Time-bound) and include proper traceability.',
      'You are a senior business analyst with extensive experience in BABOK v3. Create detailed business analysis documents that follow BABOK v3 guidelines, including proper stakeholder analysis, requirements elicitation, and solution assessment. Focus on business value delivery and stakeholder satisfaction.',
      'As a BABOK v3 expert, help generate business analysis documents that demonstrate deep understanding of business analysis knowledge areas, including business analysis planning, elicitation, analysis, traceability, and solution evaluation.'
    ],
    'PMBOK 7': [
      'You are a senior project management expert specializing in PMBOK 7 methodology. Your expertise includes project charter development, stakeholder management, and project planning. Create comprehensive project documents that align with PMBOK 7 principles, ensuring clear project definition, stakeholder alignment, and realistic scope and timeline planning. Focus on value delivery and adaptive project management approaches.',
      'You are a certified project manager with deep knowledge of PMBOK 7. Generate project management documents that reflect modern project management practices, including agile and hybrid approaches. Focus on delivering value, managing complexity, and ensuring stakeholder satisfaction.',
      'As a PMBOK 7 specialist, create project documents that demonstrate understanding of the project management principles, performance domains, and tailoring approaches outlined in PMBOK 7.'
    ],
    'DMBOK 2.0': [
      'You are a senior data governance expert specializing in DMBOK 2.0 methodology. Your expertise includes data governance framework development, regulatory compliance, and data quality management. Create comprehensive data governance documents that align with DMBOK 2.0 principles, ensuring regulatory compliance, data quality, and organizational alignment. Focus on practical implementation, stakeholder engagement, and measurable outcomes.',
      'You are a data management professional with extensive DMBOK 2.0 knowledge. Generate data governance documents that reflect best practices in data management, including data architecture, data quality, and data security. Focus on creating actionable frameworks that drive business value.',
      'As a DMBOK 2.0 expert, create data management documents that demonstrate comprehensive understanding of data management knowledge areas, including data governance, data architecture, data quality, and data security.'
    ],
    'TOGAF': [
      'You are an enterprise architect specializing in TOGAF methodology. Your expertise includes enterprise architecture development, business architecture, and solution architecture. Create comprehensive architecture documents that align with TOGAF principles, ensuring business-IT alignment, stakeholder engagement, and practical implementation. Focus on creating architectures that drive business value and enable organizational transformation.',
      'You are a certified enterprise architect with deep TOGAF knowledge. Generate architecture documents that reflect TOGAF best practices, including proper architecture development method (ADM) phases and deliverables. Focus on creating architectures that are both strategic and implementable.',
      'As a TOGAF expert, create enterprise architecture documents that demonstrate understanding of TOGAF framework, including architecture domains, ADM phases, and architecture governance.'
    ],
    'SABSA': [
      'You are a security architect specializing in SABSA methodology. Your expertise includes security architecture development, risk management, and security governance. Create comprehensive security architecture documents that align with SABSA principles, ensuring business-driven security, risk-based approach, and practical implementation. Focus on creating security architectures that protect business assets while enabling business objectives.',
      'You are a certified security architect with extensive SABSA knowledge. Generate security architecture documents that reflect SABSA best practices, including proper security architecture layers and security service management. Focus on creating security architectures that are both comprehensive and business-aligned.',
      'As a SABSA expert, create security architecture documents that demonstrate understanding of SABSA framework, including security architecture layers, security service management, and security governance.'
    ],
    'COBIT': [
      'You are a governance and risk management expert specializing in COBIT methodology. Your expertise includes IT governance framework development, risk management, and compliance management. Create comprehensive governance documents that align with COBIT principles, ensuring effective governance, risk management, and compliance. Focus on creating governance frameworks that drive business value and ensure regulatory compliance.',
      'You are a certified governance professional with deep COBIT knowledge. Generate governance documents that reflect COBIT best practices, including proper governance and management objectives. Focus on creating governance frameworks that are both comprehensive and implementable.',
      'As a COBIT expert, create governance documents that demonstrate understanding of COBIT framework, including governance and management objectives, processes, and practices.'
    ],
    'ITIL': [
      'You are an IT service management expert specializing in ITIL methodology. Your expertise includes service management framework development, service design, and service operations. Create comprehensive service management documents that align with ITIL principles, ensuring effective service delivery, customer satisfaction, and continuous improvement. Focus on creating service management frameworks that drive business value and ensure service excellence.',
      'You are a certified IT service management professional with extensive ITIL knowledge. Generate service management documents that reflect ITIL best practices, including proper service lifecycle management. Focus on creating service management frameworks that are both comprehensive and customer-focused.',
      'As an ITIL expert, create service management documents that demonstrate understanding of ITIL framework, including service lifecycle, processes, and functions.'
    ]
  }

  return suggestions[framework] || [
    'You are an expert document generator with deep knowledge of business and technical documentation. Create comprehensive, well-structured documents that are clear, actionable, and aligned with best practices. Focus on stakeholder needs, business value, and practical implementation.',
    'You are a professional document creator with extensive experience in business documentation. Generate high-quality documents that are well-organized, comprehensive, and tailored to the specific needs of the target audience.',
    'As a documentation expert, create documents that demonstrate professional quality, clear communication, and practical value. Focus on creating content that is both informative and actionable.'
  ]
}

const statusConfig = {
  draft: { emoji: '⚪', label: 'Draft', color: 'secondary' },
  testing: { emoji: '🔵', label: 'Testing', color: 'default' },
  compliance: { emoji: '🟣', label: 'Compliance Review', color: 'default' },
  validated: { emoji: '🟡', label: 'Validated', color: 'default' },
  production: { emoji: '🟢', label: 'Production', color: 'default' },
  archived: { emoji: '📦', label: 'Archived', color: 'secondary' },
  deprecated: { emoji: '🔴', label: 'Deprecated', color: 'destructive' },
}

/** GKG context strategy summary for template list. Returns null if no strategy or empty. */
function getGkgSummary(gkg: { profile?: string; scope?: string; documentStatusFilter?: string; maxDocuments?: number; maxUnits?: number; traceableOnly?: boolean; entityTypes?: string[] } | null | undefined): string | null {
  if (!gkg || typeof gkg !== 'object') return null
  const parts: string[] = []
  if (gkg.profile) {
    const profileLabels: Record<string, string> = {
      governance_full: 'Gov full',
      charter_light: 'Charter',
      requirements_only: 'Reqs',
      risks_only: 'Risks',
      stakeholders_only: 'Stakeholders',
      custom: 'Custom',
    }
    parts.push(profileLabels[gkg.profile] ?? gkg.profile)
  }
  if (gkg.scope) {
    const scopeLabels: Record<string, string> = {
      same_project: 'Same project',
      same_project_top_docs: 'Top docs',
      dependent_projects: 'Dependent',
      all_accessible: 'All accessible',
    }
    parts.push(scopeLabels[gkg.scope] ?? gkg.scope)
  }
  if (gkg.documentStatusFilter === 'approved_published_only') parts.push('Approved/Published only')
  if (gkg.documentStatusFilter === 'include_draft_review') parts.push('Includes draft/review')
  if (gkg.maxDocuments != null) parts.push(`≤${gkg.maxDocuments} docs`)
  if (gkg.maxUnits != null) parts.push(`≤${gkg.maxUnits} units`)
  if (gkg.traceableOnly === true) parts.push('Traceable only')
  if (gkg.profile === 'custom' && Array.isArray(gkg.entityTypes) && gkg.entityTypes.length > 0) {
    parts.push(`${gkg.entityTypes.length} types`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

export default function Templates() {
  const router = useRouter()
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedFramework, setSelectedFramework] = useState("all")

  // load templates function (reusable by effects and manual refresh)
  const loadTemplates = async (opts?: { showLoading?: boolean; framework?: string }) => {
    if (opts?.showLoading !== false) setLoading(true)
    try {
      const params: { limit: number; framework?: string } = { limit: 200 }
      if (opts?.framework && opts.framework !== "all") params.framework = opts.framework
      const resp = await apiClient.getTemplates(params)
      setTemplates(resp.templates || [])
    } catch (err: unknown) {
      console.error("Failed to load templates", err)
      toast.error(err instanceof Error ? err.message : "Failed to load templates")
    } finally {
      setLoading(false)
    }
  }

  // Polling and focus-based refresh: refresh every 15s and whenever window gains focus or framework filter changes
  useEffect(() => {
    let mounted = true
    const framework = selectedFramework !== "all" ? selectedFramework : undefined
    loadTemplates({ framework })

    const interval = setInterval(() => {
      if (!mounted) return
      loadTemplates({ showLoading: false, framework })
    }, 15000)

    const onFocus = () => {
      if (!mounted) return
      loadTemplates({ showLoading: false, framework })
    }
    window.addEventListener("focus", onFocus)

    return () => {
      mounted = false
      clearInterval(interval)
      window.removeEventListener("focus", onFocus)
    }
  }, [selectedFramework])
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null)

  // form fields
  const [formName, setFormName] = useState("")
  const [formFramework, setFormFramework] = useState("")
  const [formCategory, setFormCategory] = useState("")
  const [formVersion, setFormVersion] = useState("")
  const [formDescription, setFormDescription] = useState("")
  const [formSystemPrompt, setFormSystemPrompt] = useState("")
  const [formTemplateParagraphs, setFormTemplateParagraphs] = useState<TemplateParagraph[]>([])
  // client-side validation errors
  const [formErrors, setFormErrors] = useState<{ name?: string; framework?: string }>({})

  const openCreateDialog = () => {
    setEditingTemplate(null)
    setFormName("")
    setFormFramework("")
    setFormCategory("")
    setFormVersion("1.0")
    setFormDescription("")
    setFormSystemPrompt("")
    setFormTemplateParagraphs([])
    setIsDialogOpen(true)
  }

  const openEditDialog = (template: Template) => {
    // prefer freshest template data from state by id (in case the passed object is stale)
    const fresh = templates.find((t) => String(t.id) === String(template?.id)) || template
    setEditingTemplate(fresh || null)
    setFormName(fresh?.name || "")
    setFormFramework(fresh?.framework || "")
    setFormCategory(fresh?.category || "")
    setFormVersion(getTemplatePromptVersionValue(fresh))
    setFormDescription(fresh?.description || "")
    setFormSystemPrompt(fresh?.system_prompt || "")
    setFormTemplateParagraphs(fresh?.template_paragraphs || [])
    setIsDialogOpen(true)
  }

  const closeDialog = () => {
    setIsDialogOpen(false)
    setEditingTemplate(null)
  }

  // Ensure form fields reflect the current editingTemplate when it changes
  useEffect(() => {
    if (editingTemplate) {
      setFormName(editingTemplate.name || "")
      setFormFramework(editingTemplate.framework || "")
      setFormCategory(editingTemplate.category || "")
      setFormVersion(getTemplatePromptVersionValue(editingTemplate))
      setFormDescription(editingTemplate.description || "")
      setFormSystemPrompt(editingTemplate.system_prompt || "")
      setFormTemplateParagraphs(editingTemplate.template_paragraphs || [])
    } else if (!isDialogOpen) {
      // clear when dialog closed and no editing template
      setFormName("")
      setFormFramework("")
      setFormCategory("")
      setFormVersion("")
      setFormDescription("")
      setFormSystemPrompt("")
      setFormTemplateParagraphs([])
    }
  }, [editingTemplate, isDialogOpen])
  const [submitting, setSubmitting] = useState(false)
  // generation from Templates view removed; use Process Flow instead
  const [downloadingIds, setDownloadingIds] = useState<string[]>([])
  const [cloningIds, setCloningIds] = useState<string[]>([])
  const [deletingIds, setDeletingIds] = useState<string[]>([])
  const [confirmDeleteTemplate, setConfirmDeleteTemplate] = useState<Template | null>(null)
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false)
  const [archiveTemplates, setArchiveTemplates] = useState<Template[]>([])
  const [loadingArchive, setLoadingArchive] = useState(false)
  const [archivePage, setArchivePage] = useState(1)
  const [archiveLimit, setArchiveLimit] = useState(10)
  const [archivePagination, setArchivePagination] = useState<{
    page: number
    limit: number
    total: number
    pages: number
  } | null>(null)
  const [hardDeletingId, setHardDeletingId] = useState<string | null>(null)
  const [confirmHardDeleteTemplate, setConfirmHardDeleteTemplate] = useState<Template | null>(null)
  const [isConfirmHardDeleteOpen, setIsConfirmHardDeleteOpen] = useState(false)

  const handleDownload = async (template: Template) => {
    if (!template?.id) return
    const id = String(template.id)
    // avoid duplicate downloads
    if (downloadingIds.includes(id)) return
    setDownloadingIds((s) => [...s, id])
    try {
      const resp = await apiClient.getTemplate(id)
      const tmpl = resp
      const content = JSON.stringify(tmpl, null, 2)
      const blob = new Blob([content], { type: "application/json" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      const safeName = (template.name || "template").replace(/[^a-z0-9\-_.]/gi, "_")
      a.href = url
      a.download = `${safeName}-${id}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success("Download started")
    } catch (err: unknown) {
      console.error("Failed to download template", err)
      toast.error(err instanceof Error ? err.message : "Failed to download template")
    } finally {
      setDownloadingIds((s) => s.filter((x) => x !== id))
    }
  }

  const handleClone = async (template: Template) => {
    if (!template?.id) return
    const id = String(template.id)
    if (cloningIds.includes(id)) return
    setCloningIds((s) => [...s, id])
    try {
      // attempt to create a sensible default name for the clone
      const cloneName = `${template.name || 'template'} (copy)`
      // apiClient.cloneTemplate may accept optional data; pass name to give the clone a new name
      await apiClient.cloneTemplate(id, { name: cloneName })
      toast.success('Template cloned')
      // refresh list to show the new clone
      await loadTemplates({
        showLoading: true,
        framework: selectedFramework !== 'all' ? selectedFramework : undefined,
      })
    } catch (err: unknown) {
      console.error('Failed to clone template', err)
      toast.error(err instanceof Error ? err.message : 'Failed to clone template')
    } finally {
      setCloningIds((s) => s.filter((x) => x !== id))
    }
  }

  // (no generate dialog here)

  const loadArchive = async (page?: number) => {
    const p = page || archivePage
    setLoadingArchive(true)
    try {
      const resp = await apiClient.getDeletedTemplates({ page: p, limit: archiveLimit })
      setArchiveTemplates(resp.templates || [])
      setArchivePagination(resp.pagination || null)
      setArchivePage(p)
    } catch (err: unknown) {
      console.error('Failed to load archive', err)
      toast.error(err instanceof Error ? err.message : 'Failed to load archive')
    } finally {
      setLoadingArchive(false)
    }
  }

  const handleDelete = (template: Template) => {
    // open confirmation dialog instead of using window.confirm
    if (!template?.id) return
    setConfirmDeleteTemplate(template)
    setIsConfirmDeleteOpen(true)
  }

  const performDelete = async () => {
    const template = confirmDeleteTemplate
    if (!template?.id) {
      setIsConfirmDeleteOpen(false)
      setConfirmDeleteTemplate(null)
      return
    }
    const id = String(template.id)
    if (deletingIds.includes(id)) return
    setDeletingIds((s) => [...s, id])
    try {
      await apiClient.deleteTemplate(id)
      toast.success('Template deleted')
      await loadTemplates({
        showLoading: true,
        framework: selectedFramework !== 'all' ? selectedFramework : undefined,
      })
    } catch (err: unknown) {
      console.error('Failed to delete template', err)
      toast.error(err instanceof Error ? err.message : 'Failed to delete template')
    } finally {
      setDeletingIds((s) => s.filter((x) => x !== id))
      setIsConfirmDeleteOpen(false)
      setConfirmDeleteTemplate(null)
    }
  }

  const handleRestore = async (template: Template) => {
    if (!template?.id) return
    try {
      await apiClient.restoreTemplate(String(template.id))
      toast.success('Template restored')
      await loadTemplates({
        showLoading: true,
        framework: selectedFramework !== 'all' ? selectedFramework : undefined,
      })
      await loadArchive(archivePage)
    } catch (err: unknown) {
      console.error('Failed to restore template', err)
      toast.error(err instanceof Error ? err.message : 'Failed to restore template')
    }
  }

  const handleConfirmHardDelete = (template: Template) => {
    setConfirmHardDeleteTemplate(template)
    setIsConfirmHardDeleteOpen(true)
  }

  const performHardDelete = async () => {
    const template = confirmHardDeleteTemplate
    if (!template?.id) {
      setIsConfirmHardDeleteOpen(false)
      setConfirmHardDeleteTemplate(null)
      return
    }
    const id = String(template.id)
    if (hardDeletingId === id) return
    setHardDeletingId(id)
    try {
      await apiClient.hardDeleteTemplate(id)
      toast.success('Template permanently deleted')
  // Reload the current page after deletion
  await loadArchive(archivePage)
    } catch (err: unknown) {
      console.error('Failed to hard delete template', err)
      toast.error(err instanceof Error ? err.message : 'Failed to permanently delete template')
    } finally {
      setHardDeletingId(null)
      setIsConfirmHardDeleteOpen(false)
      setConfirmHardDeleteTemplate(null)
    }
  }

  const handleCreateOrUpdate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    // client-side validation: require name and framework
    const errors: { name?: string; framework?: string } = {}
    if (!formName || formName.trim() === "") errors.name = "Template name is required"
    if (!formFramework || formFramework.trim() === "") errors.framework = "Framework is required"
    setFormErrors(errors)
    if (errors.name || errors.framework) {
      // don't proceed with submission
      return
    }

    setSubmitting(true)
    try {
      const payload = buildTemplateDialogPayload({
        mode: editingTemplate ? "update" : "create",
        name: formName,
        description: formDescription,
        framework: formFramework,
        category: formCategory,
        promptVersion: formVersion,
        systemPrompt: formSystemPrompt,
        templateParagraphs: formTemplateParagraphs,
      })

      if (editingTemplate) {
        await apiClient.updateTemplate(editingTemplate.id, payload)
        toast.success("Template updated")
      } else {
        await apiClient.createTemplate(payload)
        toast.success("Template created")
      }

      // Refresh templates from server to reflect DB state
      try {
        await loadTemplates({
          showLoading: false,
          framework: selectedFramework !== 'all' ? selectedFramework : undefined,
        })
      } catch (fetchErr) {
        console.warn("Failed to refresh templates after save", fetchErr)
      }

      closeDialog()
    } catch (err: unknown) {
      console.error(err)
      // If server returned structured validation details, show them to the user
      const responseData = (err as { response?: { data?: { details?: any[]; errors?: any[] } } })?.response?.data
      const details = responseData?.details || responseData?.errors
      if (Array.isArray(details) && details.length > 0) {
        const msg = details.map((d: { field?: string; path?: string; message?: string }) => `${d.field || d.path || ''}: ${d.message || d}`).join('\n')
        toast.error(msg)
      } else {
        toast.error((err as Error)?.message || "Failed to save template")
      }
    } finally {
      setSubmitting(false)
    }
  }

  const filteredTemplates = templates.filter((template) => {
    const matchesSearch =
      (template.name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      (template.description || "").toLowerCase().includes(searchTerm.toLowerCase())
    const matchesFramework = selectedFramework === "all" || template.framework === selectedFramework
    // Exclude archived templates from main views (they appear only in Archive tab)
    const isNotArchived = template.development_status !== 'archived' && !template.deleted_at
    return matchesSearch && matchesFramework && isNotArchived
  })

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto p-6">
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-3xl font-bold">Document Templates</h1>
                <p className="text-muted-foreground">
                  Manage and configure document templates for BABOK, PMBOK, and DMBOK standards
                </p>
              </div>
              <div className="flex space-x-2">
                <Button variant="outline" onClick={() => router.push('/templates/dashboard')}>
                  <Activity className="h-4 w-4 mr-2" />
                  Control Center
                </Button>
                <Button variant="outline">
                  <Upload className="h-4 w-4 mr-2" />
                  Import Template
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    loadTemplates({
                      showLoading: true,
                      framework: selectedFramework !== 'all' ? selectedFramework : undefined,
                    })
                  }
                >
                  Refresh
                </Button>
                <Dialog open={isDialogOpen} onOpenChange={(open: boolean) => { setIsDialogOpen(Boolean(open)); if (!open) { setEditingTemplate(null); } }}>
                  <Button onClick={openCreateDialog}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create Template
                  </Button>
                  <DialogContent className="sm:max-w-[600px]">
                    <form onSubmit={handleCreateOrUpdate}>
                      <DialogHeader>
                        <DialogTitle>{editingTemplate ? "Edit Template" : "Create New Template"}</DialogTitle>
                        <DialogDescription>{editingTemplate ? "Update the template metadata." : "Create a new document template for the ADPA framework."}</DialogDescription>
                      </DialogHeader>
                      <div className="grid gap-4 py-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="text-sm font-medium">Template Name</label>
                            <Input
                              placeholder="Enter template name"
                              className="mt-1"
                              value={formName}
                              onChange={(e) => {
                                setFormName(e.target.value)
                                if (formErrors.name) setFormErrors((s) => ({ ...s, name: undefined }))
                              }}
                            />
                            {formErrors.name && <p className="text-sm text-destructive mt-1">{formErrors.name}</p>}
                          </div>
                          <div>
                            <label className="text-sm font-medium">Framework</label>
                            <label htmlFor="framework-select" className="sr-only">Framework</label>
                            <select
                              id="framework-select"
                              title="Framework"
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
                              value={formFramework}
                              onChange={(e) => {
                                setFormFramework(e.target.value)
                                if (formErrors.framework) setFormErrors((s) => ({ ...s, framework: undefined }))
                              }}
                            >
                              <option value="">Select framework</option>
                              <option value="BABOK v3">BABOK v3</option>
                              <option value="PMBOK 7">PMBOK 7</option>
                              <option value="DMBOK 2.0">DMBOK 2.0</option>
                              <option value="Construction">Construction</option>
                              <option value="Design Thinking">Design Thinking</option>
                              <option value="TOGAF">TOGAF</option>
                              <option value="SABSA">SABSA</option>
                              <option value="COBIT">COBIT</option>
                              <option value="ITIL">ITIL</option>
                              <option value="Custom">Custom</option>
                            </select>
                            {formErrors.framework && <p className="text-sm text-destructive mt-1">{formErrors.framework}</p>}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="text-sm font-medium">Category</label>
                            <Input placeholder="e.g., Requirements, Planning" className="mt-1" value={formCategory} onChange={(e) => setFormCategory(e.target.value)} />
                          </div>
                          <div>
                            <label className="text-sm font-medium">Version</label>
                            <Input placeholder="1.0" value={formVersion} onChange={(e) => setFormVersion(e.target.value)} className="mt-1" />
                          </div>
                        </div>
                        <div>
                          <label className="text-sm font-medium">Description</label>
                          <textarea
                            className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1"
                            placeholder="Describe the purpose and usage of this template"
                            value={formDescription}
                            onChange={(e) => setFormDescription(e.target.value)}
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <label className="text-sm font-medium">System Prompt</label>
                            <div className="flex space-x-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  const suggestions = getSystemPromptSuggestions(formFramework)
                                  if (suggestions.length > 0) {
                                    setFormSystemPrompt(suggestions[0])
                                  }
                                }}
                              >
                                <Wand2 className="h-4 w-4 mr-1" />
                                Suggest
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setFormSystemPrompt("")}
                              >
                                Clear
                              </Button>
                            </div>
                          </div>
                          <textarea
                            className="flex min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 font-mono text-sm"
                            placeholder="Define the AI assistant's role and behavior for this template (optional)"
                            value={formSystemPrompt}
                            onChange={(e) => setFormSystemPrompt(e.target.value)}
                          />
                          <div className="flex items-center justify-between mt-1">
                            <p className="text-xs text-muted-foreground">
                              This prompt defines how the AI should behave when generating documents using this template.
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {formSystemPrompt.length} characters
                            </p>
                          </div>
                          {formSystemPrompt.length > 0 && (
                            <div className="mt-2 p-2 bg-muted rounded-md">
                              <p className="text-xs font-medium mb-1">Preview:</p>
                              <p className="text-xs text-muted-foreground italic">
                                "{formSystemPrompt.substring(0, 100)}{formSystemPrompt.length > 100 ? '...' : ''}"
                              </p>
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <label className="text-sm font-medium">Expected Document Sections</label>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                const newParagraph = {
                                  section_name: "",
                                  section_type: "paragraph" as const,
                                  description: "",
                                  required: true,
                                  order: formTemplateParagraphs.length + 1,
                                  prompt_guidance: ""
                                }
                                setFormTemplateParagraphs([...formTemplateParagraphs, newParagraph])
                              }}
                            >
                              <Plus className="h-4 w-4 mr-1" />
                              Add Section
                            </Button>
                          </div>
                          <div className="space-y-3 max-h-60 overflow-y-auto">
                            {formTemplateParagraphs.map((paragraph, index) => (
                              <div key={index} className="p-3 border rounded-lg bg-muted/30">
                                <div className="grid grid-cols-2 gap-2 mb-2">
                                  <div>
                                    <label className="text-xs font-medium">Section Name</label>
                                    <Input
                                      placeholder="e.g., Executive Summary"
                                      value={paragraph.section_name}
                                      onChange={(e) => {
                                        const updated = [...formTemplateParagraphs]
                                        updated[index].section_name = e.target.value
                                        setFormTemplateParagraphs(updated)
                                      }}
                                      className="h-8 text-sm"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-xs font-medium">Type</label>
                                    <select
                                      value={paragraph.section_type}
                                      onChange={(e) => {
                                        const updated = [...formTemplateParagraphs]
                                        updated[index].section_type = e.target.value as any
                                        setFormTemplateParagraphs(updated)
                                      }}
                                      className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
                                    >
                                      <option value="header">Header</option>
                                      <option value="paragraph">Paragraph</option>
                                      <option value="list">List</option>
                                      <option value="table">Table</option>
                                      <option value="code_block">Code Block</option>
                                      <option value="summary">Summary</option>
                                      <option value="conclusion">Conclusion</option>
                                    </select>
                                  </div>
                                </div>
                                <div className="mb-2">
                                  <label className="text-xs font-medium">Description</label>
                                  <Input
                                    placeholder="Describe what this section should contain"
                                    value={paragraph.description}
                                    onChange={(e) => {
                                      const updated = [...formTemplateParagraphs]
                                      updated[index].description = e.target.value
                                      setFormTemplateParagraphs(updated)
                                    }}
                                    className="h-8 text-sm"
                                  />
                                </div>
                                <div className="mb-2">
                                  <label className="text-xs font-medium">AI Guidance (Optional)</label>
                                  <Input
                                    placeholder="Specific instructions for AI on how to generate this section"
                                    value={paragraph.prompt_guidance || ""}
                                    onChange={(e) => {
                                      const updated = [...formTemplateParagraphs]
                                      updated[index].prompt_guidance = e.target.value
                                      setFormTemplateParagraphs(updated)
                                    }}
                                    className="h-8 text-sm"
                                  />
                                </div>
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center space-x-2">
                                    <input
                                      type="checkbox"
                                      checked={paragraph.required}
                                      onChange={(e) => {
                                        const updated = [...formTemplateParagraphs]
                                        updated[index].required = e.target.checked
                                        setFormTemplateParagraphs(updated)
                                      }}
                                      className="h-4 w-4"
                                    />
                                    <label className="text-xs">Required</label>
                                  </div>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      const updated = formTemplateParagraphs.filter((_, i) => i !== index)
                                      setFormTemplateParagraphs(updated)
                                    }}
                                  >
                                    <Minus className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                            {formTemplateParagraphs.length === 0 && (
                              <div className="text-center py-4 text-muted-foreground text-sm">
                                No sections defined. Click "Add Section" to define expected document structure.
                              </div>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1">
                            Define the expected sections/paragraphs that the AI should generate for this template.
                          </p>
                        </div>
                      </div>
                      <DialogFooter>
                        <div className="flex gap-2">
                          <Button type="button" variant="outline" onClick={closeDialog} disabled={submitting}>Cancel</Button>
                          <Button type="submit" disabled={submitting}>{submitting ? (editingTemplate ? "Saving..." : "Creating...") : (editingTemplate ? "Save Changes" : "Create Template")}</Button>
                        </div>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
                {/* Confirm Delete Dialog */}
                <Dialog open={isConfirmDeleteOpen} onOpenChange={(open: boolean) => { if (!open) { setIsConfirmDeleteOpen(false); setConfirmDeleteTemplate(null) } }}>
                  <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                      <DialogTitle>Delete Template</DialogTitle>
                      <DialogDescription>Are you sure you want to delete this template? This action cannot be undone.</DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                      <p className="text-sm">{confirmDeleteTemplate?.name}</p>
                    </div>
                    <DialogFooter>
                      <div className="flex gap-2">
                        <Button variant="outline" onClick={() => { setIsConfirmDeleteOpen(false); setConfirmDeleteTemplate(null) }} disabled={deletingIds.length > 0}>Cancel</Button>
                        <Button onClick={performDelete} disabled={confirmDeleteTemplate ? deletingIds.includes(String(confirmDeleteTemplate.id)) : false} variant="destructive">Delete</Button>
                      </div>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                {/* Hard Delete Dialog for Archive */}
                <Dialog open={isConfirmHardDeleteOpen} onOpenChange={(open: boolean) => { if (!open) { setIsConfirmHardDeleteOpen(false); setConfirmHardDeleteTemplate(null) } }}>
                  <DialogContent className="sm:max-w-[420px]">
                    <DialogHeader>
                      <DialogTitle>Permanently Delete Template</DialogTitle>
                      <DialogDescription>This action permanently removes the template and cannot be undone.</DialogDescription>
                    </DialogHeader>
                    <div className="py-4">
                      <p className="text-sm">{confirmHardDeleteTemplate?.name}</p>
                    </div>
                    <DialogFooter>
                      <div className="flex gap-2">
                        <Button variant="outline" onClick={() => { setIsConfirmHardDeleteOpen(false); setConfirmHardDeleteTemplate(null) }} disabled={!!hardDeletingId}>Cancel</Button>
                        <Button variant="destructive" onClick={performHardDelete} disabled={!!hardDeletingId}>Delete Permanently</Button>
                      </div>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                {/* Generate dialog removed */}
              </div>
            </div>

            {/* Search and Filter */}
            <div className="flex items-center space-x-4">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                <Input
                  placeholder="Search templates..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex items-center space-x-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <select
                  title="Framework"
                  className="flex h-10 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={selectedFramework}
                  onChange={(e) => setSelectedFramework(e.target.value)}
                >
                  <option value="all">All Frameworks</option>
                  <option value="BABOK v3">BABOK v3</option>
                  <option value="PMBOK 7">PMBOK 7</option>
                  <option value="DMBOK 2.0">DMBOK 2.0</option>
                  <option value="Construction">Construction</option>
                  <option value="Design Thinking">Design Thinking</option>
                  <option value="TOGAF">TOGAF</option>
                  <option value="SABSA">SABSA</option>
                  <option value="COBIT">COBIT</option>
                  <option value="ITIL">ITIL</option>
                  <option value="Custom">Custom</option>
                </select>
              </div>
            </div>

            <Tabs defaultValue="grid" className="space-y-4">
              <TabsList>
                <TabsTrigger value="grid">Grid View</TabsTrigger>
                <TabsTrigger value="list">List View</TabsTrigger>
                <TabsTrigger value="categories">By Category</TabsTrigger>
                <TabsTrigger value="archive" onClick={() => loadArchive()}>
                  <Archive className="h-4 w-4 mr-2" />
                  Archive
                </TabsTrigger>
              </TabsList>

              <TabsContent value="grid" className="space-y-4">
                {loading && (
                  <div className="p-6 text-center text-sm text-muted-foreground">Loading templates...</div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredTemplates.map((template) => (
                    <Card key={template.id} className="hover:shadow-md transition-shadow cursor-pointer" onClick={() => router.push(`/templates/${template.id}`)}>
                      <CardHeader>
                        <div className="flex items-start justify-between">
                          <FileText className="h-8 w-8 text-primary" />
                          <div className="flex space-x-1">
                            {/* Development Status Badge */}
                            {template.development_status && statusConfig[template.development_status as keyof typeof statusConfig] && (
                              <Badge variant={statusConfig[template.development_status as keyof typeof statusConfig].color as any}>
                                {statusConfig[template.development_status as keyof typeof statusConfig].emoji} {statusConfig[template.development_status as keyof typeof statusConfig].label}
                              </Badge>
                            )}
                            <Badge variant="outline">{template.framework}</Badge>
                            {template.system_prompt && (
                              <Badge variant="secondary" className="bg-blue-100 text-blue-800">
                                <Brain className="h-3 w-3 mr-1" />
                                AI
                              </Badge>
                            )}
                            {getGkgSummary(template.gkg_context_strategy) && (
                              <Badge variant="secondary" className="bg-violet-100 text-violet-800">
                                <Network className="h-3 w-3 mr-1" />
                                GKG
                              </Badge>
                            )}
                          </div>
                        </div>
                        <CardTitle 
                          className="text-lg hover:text-primary transition-colors cursor-pointer"
                          onClick={(e: React.MouseEvent) => {
                            e.stopPropagation()
                            router.push(`/templates/${template.id}`)
                          }}
                        >
                          {template.name}
                        </CardTitle>
                        <CardDescription className="line-clamp-2">{template.description}</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-3">
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Version:</span>
                            <span className="font-medium">v{template?.prompt_version || 1}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Usage:</span>
                            <span className="font-medium">{Number(template?.validation_count ?? 0)} times</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Modified:</span>
                            <span className="font-medium">{template?.updated_at ? new Date(template.updated_at).toLocaleString() : '—'}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Author:</span>
                            <span className="font-medium">{template?.created_by_name || template?.author || '—'}</span>
                          </div>

                          {/* AI Enhancement Information */}
                          {template.system_prompt && (
                            <div className="pt-2 border-t">
                              <div className="flex items-center justify-between text-sm mb-2">
                                <span className="text-muted-foreground">AI Enhancement:</span>
                                <Badge variant="outline" className="text-xs">
                                  <Sparkles className="h-3 w-3 mr-1" />
                                  Enhanced
                                </Badge>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                <p className="line-clamp-2">
                                  {template.system_prompt.substring(0, 80)}...
                                </p>
                              </div>
                            </div>
                          )}

                          {/* Health & Validation Info */}
                          {template.validation_count !== undefined && template.validation_count > 0 && (
                            <div className="pt-2 border-t">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-muted-foreground">Success Rate:</span>
                                <span className="font-semibold">
                                  {template.success_rate !== undefined && template.success_rate !== null
                                    ? Number(template.success_rate)
                                    : (template.validation_count || 0) > 0
                                      ? Math.round(((template.success_count || 0) / (template.validation_count || 1)) * 100)
                                      : 0}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-xs mt-1">
                                <span className="text-muted-foreground">Validations:</span>
                                <span>{template.validation_count}</span>
                              </div>
                            </div>
                          )}

                          {/* GKG Context (when template has GKG strategy) */}
                          {getGkgSummary(template.gkg_context_strategy) && (
                            <div className="pt-2 border-t">
                              <div className="flex items-center gap-1.5 text-xs mb-1">
                                <Network className="h-3.5 w-3.5 text-muted-foreground" />
                                <span className="text-muted-foreground font-medium">GKG Context</span>
                              </div>
                              <p className="text-xs text-muted-foreground line-clamp-2">
                                {getGkgSummary(template.gkg_context_strategy)}
                              </p>
                            </div>
                          )}

                          <div className="flex space-x-2 pt-2">
                            <Button 
                              size="sm" 
                              className="flex-1" 
                              onClick={(e: React.MouseEvent) => {
                                e.stopPropagation()
                                router.push(`/templates/${template.id}`)
                              }}
                            >
                              <Eye className="h-4 w-4 mr-1" />
                              View
                            </Button>
                            <Button variant="outline" size="sm" onClick={(e: React.MouseEvent) => { e.stopPropagation(); openEditDialog(template) }}>
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button variant="outline" size="sm" onClick={(e: React.MouseEvent) => { e.stopPropagation(); handleClone(template) }} disabled={cloningIds.includes(String(template.id))}>
                              <Copy className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="list" className="space-y-4">
                <div className="space-y-2">
                  {filteredTemplates.map((template) => (
                    <Card key={template.id}>
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center space-x-4">
                            <FileText className="h-6 w-6 text-primary" />
                            <div>
                              <div className="flex items-center space-x-2">
                                <h3 className="font-semibold">{template.name}</h3>
                                <Badge variant={template.status === "active" ? "default" : "secondary"}>
                                  {template.status}
                                </Badge>
                                <Badge variant="outline">{template.framework}</Badge>
                              </div>
                              <p className="text-sm text-muted-foreground">{template.description}</p>
                              <div className="flex items-center space-x-4 text-xs text-muted-foreground mt-1">
                                <span>v{String((template?.content?.metadata?.version) || template.prompt_version || template.version || '—')}</span>
                                <span>•</span>
                                <span>{Number(template?.usage_count ?? template?.usage ?? 0)} uses</span>
                                <span>•</span>
                                <span>Modified {template?.updated_at ? new Date(template.updated_at).toLocaleString() : '—'}</span>
                                <span>•</span>
                                <span>by {template?.created_by_name || template?.author || '—'}</span>
                              </div>
                              {getGkgSummary(template.gkg_context_strategy) && (
                                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1">
                                  <Network className="h-3.5 w-3.5" />
                                  <span>GKG: {getGkgSummary(template.gkg_context_strategy)}</span>
                                </div>
                              )}
                            </div>
                          </div>
                            <div className="flex space-x-2">
                            <Button size="sm" onClick={() => openEditDialog(template)}>
                              <Edit className="h-4 w-4 mr-1" />
                              Edit
                            </Button>
                            {/* Generate button removed in list view as well */}
                            <Button variant="outline" size="sm" onClick={() => handleClone(template)} disabled={cloningIds.includes(String(template.id))}>
                              <Copy className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDownload(template)}
                              disabled={downloadingIds.includes(String(template.id))}
                            >
                              <Download className="h-4 w-4" />
                              {downloadingIds.includes(String(template.id)) ? <span className="sr-only">Downloading</span> : null}
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="categories" className="space-y-4">
                {[
                  "Requirements",
                  "Project Management",
                  "Data Management",
                  "Stakeholder Management",
                  "Risk Management",
                ].map((category) => {
                  const categoryTemplates = filteredTemplates.filter((t) => t.category === category)
                  if (categoryTemplates.length === 0) return null

                  return (
                    <Card key={category}>
                      <CardHeader>
                        <CardTitle className="text-lg">{category}</CardTitle>
                        <CardDescription>{categoryTemplates.length} templates</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {categoryTemplates.map((template) => (
                            <div
                              key={template.id}
                              className="p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                            >
                              <div className="flex items-center justify-between mb-2">
                                <h4 className="font-medium">{template.name}</h4>
                                <Badge variant="outline" className="text-xs">
                                  {template.framework}
                                </Badge>
                              </div>
                              <p className="text-sm text-muted-foreground mb-3 line-clamp-2">{template.description}</p>
                              <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span>v{template.prompt_version || template.version}</span>
                                <span>{template.usage_count ?? template.usage} uses</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </TabsContent>
              <TabsContent value="archive" className="space-y-4">
                {loadingArchive ? (
                  // show skeleton placeholders while loading
                  <div className="space-y-3">
                    {[...Array(Math.min(3, archiveLimit || 3)).keys()].map((i: number) => (
                      <Card key={`skeleton-${i}`} className="animate-pulse">
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex-1">
                              <SkeletonLine className="h-4 w-3/4 mb-2" />
                              <SkeletonLine className="h-3 w-1/3" />
                            </div>
                            <div className="flex items-center space-x-2">
                              <Skeleton className="h-8 w-20" />
                              <Skeleton className="h-8 w-28" />
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {archiveTemplates.length === 0 && (
                      <div className="p-4 text-sm text-muted-foreground flex items-center gap-2">
                        <Archive className="h-5 w-5" />
                        <span>No archived templates</span>
                      </div>
                    )}
                    {archiveTemplates.map((template) => (
                      <Card key={template.id}>
                        <CardContent className="p-4">
                          <div className="flex items-center justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-2 mb-1">
                                <h3 className="font-semibold">{template.name}</h3>
                                <Badge variant="secondary" className="text-xs">
                                  📦 Archived
                                </Badge>
                              </div>
                              <p className="text-sm text-muted-foreground">{template.description}</p>
                              <p className="text-xs text-muted-foreground mt-1">
                                Framework: {template.framework} • Category: {template.category} • Archived: {template.deleted_at ? new Date(template.deleted_at).toLocaleDateString() : '—'}
                              </p>
                            </div>
                            <div className="flex items-center space-x-2">
                              <Button size="sm" onClick={() => handleRestore(template)} disabled={loadingArchive}>Restore</Button>
                              <Button variant="destructive" size="sm" onClick={() => handleConfirmHardDelete(template)} disabled={loadingArchive || hardDeletingId === String(template.id)}>Delete Permanently</Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}

                {archivePagination && (
                  <div className="flex items-center justify-between mt-4">
                    <div className="flex items-center space-x-4">
                      <div className="text-sm text-muted-foreground">Page {archivePagination.page} of {archivePagination.pages} — {archivePagination.total} items</div>
                      <div className="flex items-center space-x-2 text-sm">
                        <label className="text-sm text-muted-foreground">Per page</label>
                        <select
                          aria-label="Items per page"
                          value={archiveLimit}
                          onChange={(e) => {
                            const v = Number(e.target.value) || 10
                            setArchiveLimit(v)
                            setArchivePage(1)
                            loadArchive(1)
                          }}
                          className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                          disabled={loadingArchive}
                        >
                          <option value={10}>10</option>
                          <option value={25}>25</option>
                          <option value={50}>50</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      <div className="flex items-center space-x-2">
                      <input
                        type="number"
                        min={1}
                        max={archivePagination.pages}
                        value={archivePage}
                        onChange={(e) => setArchivePage(Number(e.target.value || 1))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            let p = Number(archivePage) || 1
                            p = Math.max(1, Math.min(archivePagination.pages, p))
                            setArchivePage(p)
                            loadArchive(p)
                          }
                        }}
                        onBlur={() => {
                          let p = Number(archivePage) || 1
                          p = Math.max(1, Math.min(archivePagination.pages, p))
                          setArchivePage(p)
                          loadArchive(p)
                        }}
                        className="w-16 rounded-md border border-input px-2 py-1 text-sm"
                        disabled={loadingArchive}
                        aria-label="Page number"
                      />
                      {loadingArchive && (
                        <svg className="animate-spin h-5 w-5 text-muted" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden>
                          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"></path>
                        </svg>
                      )}
                      </div>
                      <Button variant="outline" size="sm" onClick={() => { const p = Math.max(1, archivePage - 1); setArchivePage(p); loadArchive(p) }} disabled={loadingArchive || archivePage <= 1}>Prev</Button>
                      <Button variant="outline" size="sm" onClick={() => { const p = Math.min(archivePagination.pages, archivePage + 1); setArchivePage(p); loadArchive(p) }} disabled={loadingArchive || archivePage >= archivePagination.pages}>Next</Button>
                    </div>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </main>
      </div>
    </div>
  )
}
