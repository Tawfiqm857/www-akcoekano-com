import type { ComponentType } from 'react'
import { template as staffLoginDetails } from './staff-login-details'
import { template as documentReview } from './document-review'
import { template as applicationDecision } from './application-decision'


export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

/**
 * Template registry — maps template names to their React Email components.
 * Import and register new templates here after creating them in this directory.
 */
export const TEMPLATES: Record<string, TemplateEntry> = {
  'staff-login-details': staffLoginDetails,
  'document-review': documentReview,
  'application-decision': applicationDecision,
}
