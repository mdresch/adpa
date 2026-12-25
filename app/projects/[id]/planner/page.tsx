"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Sidebar } from "@/components/sidebar";
import { Header } from "@/components/header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, CalendarRange } from "lucide-react";
import TaskBoard from "./TaskBoard";
import ChecklistPanel from "./ChecklistPanel";
import RollupSummary from "./RollupSummary";
import { TaskDetailsModal } from "@/components/project/TaskDetailsModal";

export default function PlannerPage() {
  const params = useParams();
  const projectId = params?.id as string;

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const handleViewTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    setModalOpen(true);
  };

  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto">
          <div className="w-full px-6 py-6 space-y-6">
            {/* Page Header with Back Button */}
            <div className="flex flex-col gap-2 border-b pb-4">
              <Link
                href={`/projects/${projectId}`}
                className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground transition-colors w-fit"
              >
                <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                Back to Project
              </Link>
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CalendarRange className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">Project Planner</h1>
                  <p className="text-sm text-muted-foreground">
                    Organize tasks, track checklists, and monitor project progress rollups.
                  </p>
                </div>
              </div>
            </div>

            {/* Planner Content */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Task Board</CardTitle>
                  <CardDescription>
                    Click any task to inspect details, status, and assignments.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <TaskBoard onViewTask={handleViewTask} />
                </CardContent>
              </Card>

              <div className="lg:col-span-1 flex flex-col gap-6">
                <ChecklistPanel />
                <RollupSummary />
              </div>
            </div>
          </div>
        </main>
      </div>

      <TaskDetailsModal
        taskId={selectedTaskId}
        open={modalOpen}
        onOpenChange={(open: boolean) => {
          setModalOpen(open);
          if (!open) setSelectedTaskId(null);
        }}
      />
    </div>
  );
}
