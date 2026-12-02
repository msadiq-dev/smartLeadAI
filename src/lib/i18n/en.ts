/**
 * Centralized UI copy for English in MVP-Lite so an Urdu interface can be added cleanly later
 * (RPD Section 10).
 */
export const enCopy = {
  brandName: 'SmartLead AI',
  tagline: 'Local-language lead response for real estate and service teams.',
  nav: {
    features: 'Features',
    workflow: 'Workflow',
    security: 'Security',
    signIn: 'Sign in',
    startPilot: 'Start Free Pilot',
  },
  auth: {
    signInTitle: 'Sign in to your workspace',
    signUpTitle: 'Create your SmartLead AI account',
    verifyTitle: 'Verify your email address',
    forgotTitle: 'Reset your password',
    resetTitle: 'Choose a new password',
  },
  onboarding: {
    title: 'Set up your agency workspace',
    subtitle:
      'Configure your business defaults once. You can refine approved FAQs and lead sources next.',
    submit: 'Create workspace',
  },
  dashboard: {
    emptyTitle: 'Your workspace is ready for leads',
    emptyDescription:
      'Workspace isolation, subscription tier, and reply defaults are active. Lead CRM, hosted public forms, CSV import, AI qualification, and WhatsApp click-to-chat arrive in the next milestones.',
  },
} as const;
