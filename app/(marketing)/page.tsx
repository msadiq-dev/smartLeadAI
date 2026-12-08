import { HomePageContent } from '@/components/marketing/HomePageContent';
import { getMessages } from '@/lib/i18n';
import { getPublicActivePlans } from '@/lib/plans/public';
import { buildMetadata } from '@/lib/seo/metadata';

export const revalidate = 3600;

const homeMessages = getMessages('en').home;

export const metadata = buildMetadata({
  title: homeMessages.meta.title,
  description: homeMessages.meta.description,
  path: '/',
  locale: 'en',
});

export default async function HomePage() {
  const plans = await getPublicActivePlans();
  return <HomePageContent locale="en" plans={plans} />;
}
