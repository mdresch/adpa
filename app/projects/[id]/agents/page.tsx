"use client";

import React, { useState, useEffect, use, useCallback } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ProjectPhaseRoadmap } from './components/ProjectPhaseRoadmap';
import { AgentRunMonitor } from '@/app/agent-workspace/components/AgentRunMonitor';
import { apiClient } from '@/lib/api';
import { toast } from '@/lib/notify';
import { ArrowLeft, Loader2, Play, RefreshCw } from '@/components/ui/icons-shim';
import { Bot } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';

interface RunHistoryItem {
    id: string;
    status: 'pending' | 'running' | 'completed' | 'failed' | 'stopped';
    startedAt?: string;
    started_at?: string;
    created_at?: string;
    completedAt?: string;
    durationMs?: number;
    duration_ms?: number;
}

export default function ProjectAgentsPage({ params }: { params: Promise<{ id: string }> }) {
    const { id: projectId } = use(params);
    const [isStarting, setIsStarting] = useState(false);
    const [goal, setGoal] = useState('Execute 10-phase project lifecycle analysis and governance review');
    const [activeRunId, setActiveRunId] = useState<string | null>(null);
    const [runHistory, setRunHistory] = useState<RunHistoryItem[]>([]);
    const [isLoadingHistory, setIsLoadingHistory] = useState(true);

    const fetchRunHistory = useCallback(async () => {
        try {
            setIsLoadingHistory(true);
            const response = await apiClient.get<{ runs: RunHistoryItem[] }>(`/agents/project/${projectId}/runs`);
            const runs = response.runs || [];
            setRunHistory(runs);

            // Auto-attach to an in-progress run (or the most recent run) if none is selected
            setActiveRunId((prev) => {
                if (prev) return prev;
                const active = runs.find((r) => r.status === 'running' || r.status === 'pending');
                return active?.id || runs[0]?.id || null;
            });
        } catch (error) {
            console.error("Failed to fetch run history:", error);
            toast.error("Failed to load run history.");
        } finally {
            setIsLoadingHistory(false);
        }
    }, [projectId]);

    useEffect(() => {
        if (projectId) {
            fetchRunHistory();
        }
    }, [projectId, fetchRunHistory]);

    const handleStartRun = async () => {
        if (!goal.trim()) {
            toast.error("Please enter a goal for the run.");
            return;
        }
        try {
            setIsStarting(true);
            const response = await apiClient.post<{ runId: string }>(`/agents/project/${projectId}/run`, {
                goal: goal.trim(),
            });

            toast.success("Agent orchestration run started successfully!");
            if (response.runId) {
                setActiveRunId(response.runId);
                fetchRunHistory();
            }
        } catch (error: unknown) {
            console.error("Failed to start run:", error);
            const errorMessage = error instanceof Error ? error.message : "Failed to start orchestration run. Please try again.";
            toast.error(errorMessage);
        } finally {
            setIsStarting(false);
        }
    };

    const getStatusBadgeVariant = (status: string) => {
        switch (status) {
            case 'completed':
                return 'default';
            case 'failed':
            case 'stopped':
                return 'destructive';
            case 'running':
            case 'pending':
                return 'secondary';
            default:
                return 'outline';
        }
    };

    return (
        <div className="container mx-auto max-w-7xl px-4 py-6 space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
                <div className="space-y-1">
                    <Link
                        href={`/projects/${projectId}`}
                        className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                        Back to Project
                    </Link>
                    <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Bot className="h-5 w-5" />
                        </div>
                        <div>
                            <h1 className="text-2xl font-bold tracking-tight">Agent Orchestration</h1>
                            <p className="text-sm text-muted-foreground">
                                Run, monitor, and inspect 10-phase autonomous project lifecycle executions.
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Input
                        value={goal}
                        onChange={(e) => setGoal(e.target.value)}
                        placeholder="Enter goal for the orchestration run..."
                        className="w-64 sm:w-80"
                        disabled={isStarting}
                    />
                    <Button
                        variant="outline"
                        size="sm"
                        onClick={fetchRunHistory}
                        disabled={isLoadingHistory}
                    >
                        <RefreshCw className={`h-4 w-4 mr-2 ${isLoadingHistory ? 'animate-spin' : ''}`} />
                        Refresh
                    </Button>
                    <Button onClick={handleStartRun} disabled={isStarting || !goal.trim()}>
                        {isStarting ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                            <Play className="h-4 w-4 mr-2" />
                        )}
                        {isStarting ? "Starting..." : "Start New Run"}
                    </Button>
                </div>
            </div>

            {/* 10-Phase Roadmap */}
            <Card>
                <CardHeader>
                    <CardTitle>10-Phase Project Lifecycle</CardTitle>
                    <CardDescription>
                        Progress across each governance and delivery phase for the selected orchestration run.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <ProjectPhaseRoadmap projectId={projectId} activeRunId={activeRunId} />
                </CardContent>
            </Card>

            {/* Monitor + History */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle>Active Run Monitor</CardTitle>
                        <CardDescription>
                            {activeRunId
                                ? `Live telemetry and step output for run ${activeRunId.substring(0, 8)}...`
                                : "Start a new run or select a run from history to inspect its execution."}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <AgentRunMonitor runId={activeRunId} />
                    </CardContent>
                </Card>

                <Card className="lg:col-span-1">
                    <CardHeader>
                        <CardTitle>Run History</CardTitle>
                        <CardDescription>
                            Click any run to inspect its roadmap and logs.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        {isLoadingHistory ? (
                            <div className="flex justify-center py-8">
                                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                            </div>
                        ) : runHistory.length === 0 ? (
                            <p className="text-sm text-muted-foreground text-center py-8">
                                No past runs found for this project.
                            </p>
                        ) : (
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Run</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead>Started</TableHead>
                                            <TableHead className="text-right">Duration</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {runHistory.map((run) => {
                                            const isSelected = run.id === activeRunId;
                                            return (
                                                <TableRow
                                                    key={run.id}
                                                    onClick={() => setActiveRunId(run.id)}
                                                    className={`cursor-pointer transition-colors ${
                                                        isSelected ? 'bg-muted/70' : 'hover:bg-muted/40'
                                                    }`}
                                                >
                                                    <TableCell className="font-mono text-xs">
                                                        {run.id.substring(0, 8)}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Badge variant={getStatusBadgeVariant(run.status)} className="capitalize">
                                                            {run.status}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                                        {(() => {
                                                            const ts = run.startedAt || run.started_at || run.created_at;
                                                            if (!ts) return '-';
                                                            const d = new Date(ts);
                                                            return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString();
                                                        })()}
                                                    </TableCell>
                                                    <TableCell className="text-right text-xs tabular-nums">
                                                        {(run.durationMs ?? run.duration_ms)
                                                            ? `${((run.durationMs ?? run.duration_ms)! / 1000).toFixed(1)}s`
                                                            : '-'}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
