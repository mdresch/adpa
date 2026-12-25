"use client"

import React from 'react'
import { Sidebar } from '@/components/sidebar'
import { Header } from '@/components/header'
import { ResourceCapacityDashboard } from '@/components/capacity'

export default function CapacityPage() {
  return (
    <div className="flex h-screen bg-background">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />
        <main className="flex-1 overflow-y-auto">
          <div className="w-full px-6 py-6">
            <ResourceCapacityDashboard />
          </div>
        </main>
      </div>
    </div>
  )
}
