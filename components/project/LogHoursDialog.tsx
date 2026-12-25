"use client"

import { useState, useEffect } from "react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2 } from "lucide-react"
import type { Task } from "@/hooks/use-tasks"

interface LogHoursDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: Task | null
  onSubmit: (taskId: string, newActualHours: number) => Promise<void>
}

export function LogHoursDialog({ open, onOpenChange, task, onSubmit }: LogHoursDialogProps) {
  const [hoursToAdd, setHoursToAdd] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) {
      setHoursToAdd("")
    }
  }, [open])

  const currentHours = Number(task?.actual_hours || 0)
  const parsedAdd = Number(hoursToAdd || 0)
  const nextTotal = Math.max(0, currentHours + (Number.isFinite(parsedAdd) ? parsedAdd : 0))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!task || !hoursToAdd || !Number.isFinite(parsedAdd) || parsedAdd <= 0) return
    try {
      setSaving(true)
      await onSubmit(task.id, nextTotal)
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>Log Hours</DialogTitle>
          <DialogDescription>
            {task?.task_name || "Task"} — Current actual hours: {currentHours}h
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="hours-to-add">Hours to Log</Label>
            <Input
              id="hours-to-add"
              type="number"
              min="0.25"
              step="0.25"
              value={hoursToAdd}
              onChange={(e) => setHoursToAdd(e.target.value)}
              placeholder="e.g., 2.5"
              required
            />
            {hoursToAdd && Number.isFinite(parsedAdd) && parsedAdd > 0 && (
              <p className="text-xs text-muted-foreground">
                New total: <span className="font-medium text-foreground">{nextTotal}h</span>
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !hoursToAdd || parsedAdd <= 0}>
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Log Hours
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
