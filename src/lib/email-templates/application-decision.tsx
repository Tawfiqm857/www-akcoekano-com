import * as React from 'react'
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Text } from '@react-email/components'
import type { TemplateEntry } from './registry'
import * as b from './brand'

interface Props {
  full_name?: string | null
  status?: 'pending' | 'under_review' | 'approved' | 'rejected'
  review_notes?: string | null
  programme_name?: string | null
}

const STATUS_URL = 'https://www.akcoekano.com/admissions/status'

const ApplicationDecision = ({ full_name, status, review_notes, programme_name }: Props) => {
  const name = (full_name ?? '').trim() || 'Applicant'
  const programme = programme_name ? ` into ${programme_name}` : ''

  const body =
    status === 'approved' ? (
      <Text style={b.text}>
        Congratulations! You have been offered <strong style={{ color: '#166534' }}>provisional
        admission{programme}</strong> at Aminu Kano College of Education. Sign in to your status
        page to view and print your provisional admission letter.
      </Text>
    ) : status === 'rejected' ? (
      <Text style={b.text}>
        We are sorry — your application{programme} was <strong style={{ color: '#b91c1c' }}>not
        successful</strong> this session.{review_notes ? <> Note from the admissions office:{' '}
        <em>{review_notes}</em>.</> : null} You may apply again in a future session.
      </Text>
    ) : status === 'under_review' ? (
      <Text style={b.text}>
        Your application{programme} is now <strong>being reviewed</strong> by the admissions
        office. You will be notified once a decision is made.
      </Text>
    ) : (
      <Text style={b.text}>
        Your application{programme} has been received and is <strong>awaiting screening</strong>.
      </Text>
    )

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Update on your AKCOE application</Preview>
      <Body style={b.main}>
        <Container style={b.container}>
          <Section style={b.header}>
            <Heading as="h1" style={b.headerTitle}>Aminu Kano College of Education</Heading>
            <Text style={b.headerSub}>Application Update</Text>
          </Section>
          <Section style={b.card}>
            <Text style={b.text}>Dear {name},</Text>
            {body}
            <Button href={STATUS_URL} style={b.button}>
              Check my application status
            </Button>
          </Section>
          <Text style={b.footer}>Aminu Kano College of Education — Kano, Nigeria</Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ApplicationDecision,
  subject: (d: Record<string, any>) =>
    d.status === 'approved'
      ? 'Congratulations — you have been offered admission to AKCOE'
      : d.status === 'rejected'
        ? 'Update on your AKCOE application'
        : 'Your AKCOE application is being reviewed',
  displayName: 'Application decision / progress',
  previewData: {
    full_name: 'Amina Yusuf',
    status: 'approved',
    programme_name: 'NCE Islamic Studies',
  },
} satisfies TemplateEntry
