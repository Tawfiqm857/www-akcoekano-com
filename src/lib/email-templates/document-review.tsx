import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import * as b from './brand'

interface Props {
  full_name?: string | null
  document_label?: string
  status?: 'accepted' | 'rejected'
  review_notes?: string | null
}

const PORTAL_URL = 'https://www.akcoekano.com/documents'

const DocumentReview = ({ full_name, document_label, status, review_notes }: Props) => {
  const name = (full_name ?? '').trim() || 'Applicant'
  const label = document_label || 'Document'
  const accepted = status === 'accepted'

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{accepted ? `${label} accepted` : `${label} needs to be replaced`}</Preview>
      <Body style={b.main}>
        <Container style={b.container}>
          <Section style={b.header}>
            <Heading as="h1" style={b.headerTitle}>Aminu Kano College of Education</Heading>
            <Text style={b.headerSub}>Admissions Document Update</Text>
          </Section>
          <Section style={b.card}>
            <Text style={b.text}>Dear {name},</Text>
            {accepted ? (
              <Text style={b.text}>
                Good news — your <strong>{label}</strong> has been checked and{' '}
                <strong style={{ color: '#166534' }}>accepted</strong>. No further action is needed
                for this document.
              </Text>
            ) : (
              <Text style={b.text}>
                Your <strong>{label}</strong> could not be accepted and{' '}
                <strong style={{ color: '#b91c1c' }}>needs to be replaced</strong>.
                {review_notes ? <> Reason given: <em>{review_notes}</em>.</> : null}{' '}
                Please sign in and upload a clearer or correct copy.
              </Text>
            )}
            <Button href={PORTAL_URL} style={b.button}>
              Open my documents
            </Button>
          </Section>
          <Text style={b.footer}>Aminu Kano College of Education — Kano, Nigeria</Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: DocumentReview,
  subject: (d: Record<string, any>) =>
    d.status === 'accepted'
      ? `${d.document_label || 'Your document'} has been accepted`
      : `Action needed: ${d.document_label || 'your document'} was rejected`,
  displayName: 'Document review outcome',
  previewData: {
    full_name: 'Amina Yusuf',
    document_label: "O'Level result (WAEC / NECO / NABTEB)",
    status: 'rejected',
    review_notes: 'The scanned copy is blurred; please upload a clearer scan.',
  },
} satisfies TemplateEntry
