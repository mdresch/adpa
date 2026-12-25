"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { TaskMetrics } from "@/components/project/TaskMetrics"
import { TaskFilters } from "@/components/project/TaskFilters"
import { TaskTable } from "@/components/project/TaskTable"
import { TaskCardView } from "@/components/project/TaskCardView"
import { KanbanBoardView } from "@/components/project/KanbanBoardView"
import { TaskGanttViewNew as TaskGanttView } from "@/components/project/TaskGanttViewNew"
import { TaskDetailsModal } from "@/components/project/TaskDetailsModal"
import { ResourceAssignmentDialog } from "@/components/project/ResourceAssignmentDialog"
import { TaskFormModal } from "@/components/project/TaskFormModal"
import { LogHoursDialog } from "@/components/project/LogHoursDialog"
import { useTasks, useTaskMutations, type Task } from "@/hooks/use-tasks"
import { useTaskFilters } from "@/hooks/use-task-filters"
import { ArrowLeft, Download, Plus, RefreshCw, AlertCircle, LayoutGrid, Table2, Columns, Calendar } from "lucide-react"
import { toast } from '@/lib/notify'
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"

export default function TasksPage() {
  const params = useParams()
  const projectId = params?.id as string

  const { tasks, loading, error, refetch } = useTasks(projectId)
  const { filters, setFilters, filteredTasks, filterOptions } = useTaskFilters(tasks)
  const { createTask, updateTask, deleteTask } = useTaskMutations(projectId, refetch)

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [assignmentDialogOpen, setAssignmentDialogOpen] = useState(false)
  const [selectedTaskForAssignment, setSelectedTaskForAssignment] = useState<string | null>(null)
  const [formModalOpen, setFormModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [logHoursTask, setLogHoursTask] = useState<Task | null>(null)
  const [deletingTaskId, setDeletingTaskId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  
  // Load view preference from localStorage, default to 'table'
  const [viewMode, setViewMode] = useState<'table' | 'card' | 'kanban' | 'gantt'>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('tasks-view-mode')
      if (saved === 'table' || saved === 'card' || saved === 'kanban' || saved === 'gantt') {
        return saved
      }
    }
    return 'table'
  })
  
  const [sortBy, setSortBy] = useState<'assignedTo' | 'role' | 'none'>('none')

  // Persist view mode to localStorage when it changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('tasks-view-mode', viewMode)
    }
  }, [viewMode])

  const handleStatusChange = async (taskId: string, newStatus: string) => {
    try {
      await updateTask(taskId, { status: newStatus })
      await refetch()
    } catch (error) {
      console.error('Failed to update task status:', error)
      throw error
    }
  }

  const handleViewTask = (taskId: string) => {
    setSelectedTaskId(taskId)
    setModalOpen(true)
  }

  const handleEditTask = (taskId: string) => {
    const found = tasks.find((t) => t.id === taskId) || null
    setEditingTask(found)
    setFormModalOpen(true)
  }

  const handleAssignTask = (taskId: string) => {
    setSelectedTaskForAssignment(taskId)
    setAssignmentDialogOpen(true)
  }

  const handleLogHours = (taskId: string) => {
    const found = tasks.find((t) => t.id === taskId) || null
    setLogHoursTask(found)
  }

  const handleDeleteTask = async (taskId: string) => {
    setDeletingTaskId(taskId)
  }

  const confirmDeleteTask = async () => {
    if (!deletingTaskId) return
    try {
      setIsDeleting(true)
      await deleteTask(deletingTaskId)
      toast.success("Task deleted")
      setDeletingTaskId(null)
    } catch (error) {
      console.error("Failed to delete task:", error)
      toast.error("Failed to delete task")
    } finally {
      setIsDeleting(false)
    }
  }

  const handleExport = () => {
    const escapeCsv = (val: unknown) => {
      const str = val == null ? "" : String(val)
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str
    }

    const headers = [
      "Title",
      "Status",
      "Priority",
      "Assigned To",
      "Role",
      "Estimated Hours",
      "Actual Hours",
      "Due Date",
    ]

    const rows = filteredTasks.map((t: any) => [
      escapeCsv(t.task_name || t.title || ""),
      escapeCsv(t.status || ""),
      escapeCsv(t.priority || ""),
      escapeCsv(t.assigned_to_name || t.assigned_user_name || t.assigned_to || ""),
      escapeCsv(t.role_name || t.assigned_role || ""),
      escapeCsv(t.estimated_hours ?? ""),
      escapeCsv(t.actual_hours ?? ""),
      escapeCsv((t.planned_end_date || t.due_date || "").toString().slice(0, 10)),
    ])

    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `project-${projectId}-tasks.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success(`Exported ${filteredTasks.length} task(s) to CSV`)
  }

  const handleCreateTask = () => {
    setEditingTask(null)
    setFormModalOpen(true)
  }

  if (loading) {
    return (
      <div className="space-y-6 p-6">
        {/* Metrics Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i: any) => (
            <Card key={i}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-4 rounded-full" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-3 w-32 mt-2" />
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Table Skeleton */}
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <Skeleton className="h-10 w-full" />
              {[1, 2, 3, 4, 5].map((i: any) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6 p-6">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Failed to load tasks: {error.message}
          </AlertDescription>
        </Alert>
        <Button onClick={refetch} variant="outline">
          <RefreshCw className="mr-2 h-4 w-4" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <Link
          href={`/projects/${projectId}`}
          className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" />
          Back to Project
        </Link>
      </div>

      {/* Metrics Cards */}
      <TaskMetrics tasks={tasks} />

      {/* Tasks Table Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>
              Project Tasks ({filteredTasks.length}
              {filteredTasks.length !== tasks.length && ` of ${tasks.length}`})
            </CardTitle>
            <div className="flex items-center gap-2">
              {/* View Mode Switcher */}
              <Tabs value={viewMode} onValueChange={(v: string) => setViewMode(v as 'table' | 'card' | 'kanban' | 'gantt')}>
                <TabsList className="h-9">
                  <TabsTrigger value="table" className="flex items-center gap-2">
                    <Table2 className="h-4 w-4" />
                    Table
                  </TabsTrigger>
                  <TabsTrigger value="card" className="flex items-center gap-2">
                    <LayoutGrid className="h-4 w-4" />
                    Cards
                  </TabsTrigger>
                  <TabsTrigger value="kanban" className="flex items-center gap-2">
                    <Columns className="h-4 w-4" />
                    Kanban
                  </TabsTrigger>
                  <TabsTrigger value="gantt" className="flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Gantt
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <Button 
                variant="outline" 
                onClick={refetch}
                size="sm"
              >
                <RefreshCw className="mr-2 h-4 w-4" />
                Refresh
              </Button>
              <Button 
                variant="outline" 
                onClick={handleExport}
                size="sm"
              >
                <Download className="mr-2 h-4 w-4" />
                Export
              </Button>
              <Button onClick={handleCreateTask} size="sm">
                <Plus className="mr-2 h-4 w-4" />
                Add Task
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Filters */}
          <div className="space-y-4 mb-6">
            <TaskFilters
              filters={filters}
              onFiltersChange={setFilters}
              roleOptions={filterOptions.roles}
              assigneeOptions={filterOptions.assignees}
            />
            
            {/* Sort Options (for Card View) */}
            {viewMode === 'card' && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Sort by:</span>
                <Tabs value={sortBy} onValueChange={(v: string) => setSortBy(v as 'assignedTo' | 'role' | 'none')}>
                  <TabsList className="h-8">
                    <TabsTrigger value="none" className="text-xs">Default</TabsTrigger>
                    <TabsTrigger value="assignedTo" className="text-xs">Assigned To</TabsTrigger>
                    <TabsTrigger value="role" className="text-xs">Role</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
            )}
          </div>

          {/* Task View */}
          {tasks.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-muted-foreground text-lg mb-4">
                No tasks have been imported yet.
              </p>
              <p className="text-sm text-muted-foreground mb-6">
                Import tasks from WBS data or create tasks manually.
              </p>
              <Button onClick={handleCreateTask}>
                <Plus className="mr-2 h-4 w-4" />
                Create First Task
              </Button>
            </div>
          ) : viewMode === 'table' ? (
            <TaskTable
              tasks={filteredTasks}
              onViewTask={handleViewTask}
              onEditTask={handleEditTask}
              onAssignTask={handleAssignTask}
              onLogHours={handleLogHours}
              onDeleteTask={handleDeleteTask}
            />
          ) : viewMode === 'kanban' ? (
            <KanbanBoardView
              tasks={filteredTasks}
              onViewTask={handleViewTask}
              onEditTask={handleEditTask}
              onAssignTask={handleAssignTask}
              onLogHours={handleLogHours}
              onDeleteTask={handleDeleteTask}
              onStatusChange={handleStatusChange}
            />
          ) : viewMode === 'gantt' ? (
            <TaskGanttView
              tasks={filteredTasks}
              onViewTask={handleViewTask}
              projectId={projectId}
            />
          ) : (
            <TaskCardView
              tasks={filteredTasks}
              onViewTask={handleViewTask}
              onEditTask={handleEditTask}
              onAssignTask={handleAssignTask}
              onLogHours={handleLogHours}
              onDeleteTask={handleDeleteTask}
              sortBy={sortBy}
            />
          )}
        </CardContent>
      </Card>

      {/* Info Alert for 141 Tasks */}
      {tasks.length > 0 && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            <strong>{tasks.length} tasks</strong> have been imported from WBS data. 
            Click any task to view details, edit, assign resources, and log hours!
          </AlertDescription>
        </Alert>
      )}

      {/* Task Details Modal */}
      <TaskDetailsModal
        taskId={selectedTaskId}
        open={modalOpen}
        onOpenChange={(open: boolean) => {
          setModalOpen(open)
          if (!open) setSelectedTaskId(null)
        }}
        onTaskUpdated={refetch}
      />

      {/* Resource Assignment Dialog */}
      {selectedTaskForAssignment && (
        <ResourceAssignmentDialog
          open={assignmentDialogOpen}
          onOpenChange={(open: boolean) => {
            setAssignmentDialogOpen(open)
            if (!open) {
              setSelectedTaskForAssignment(null)
            }
          }}
          taskId={selectedTaskForAssignment}
          projectId={projectId}
          onSuccess={() => {
            refetch() // Refresh tasks list
            setAssignmentDialogOpen(false)
            setSelectedTaskForAssignment(null)
            toast.success("Resource assigned successfully")
          }}
        />
      )}

      {/* Create / Edit Task Modal */}
      <TaskFormModal
        open={formModalOpen}
        onOpenChange={(open: boolean) => {
          setFormModalOpen(open)
          if (!open) setEditingTask(null)
        }}
        task={editingTask}
        onSubmit={async (data) => {
          if (editingTask) {
            await updateTask(editingTask.id, data)
            toast.success("Task updated")
          } else {
            await createTask(data)
            toast.success("Task created")
          }
        }}
      />

      {/* Log Hours Dialog */}
      <LogHoursDialog
        open={Boolean(logHoursTask)}
        onOpenChange={(open: boolean) => {
          if (!open) setLogHoursTask(null)
        }}
        task={logHoursTask}
        onSubmit={async (taskId, newActualHours) => {
          await updateTask(taskId, { actual_hours: newActualHours })
          toast.success("Hours logged")
        }}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deletingTaskId)}
        onOpenChange={(open: boolean) => {
          if (!open && !isDeleting) setDeletingTaskId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Task</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this task? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteTask}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

