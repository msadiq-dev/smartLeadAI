'use client';

import { useState, useTransition, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Phone,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { savePublicProfileAction } from '@/app/app/public-profile/actions';
import { useToast } from '@/components/ui/ToastProvider';
import {
  formatTelHref,
  isSafeHttpUrl,
  normalizeAgencySlug,
} from '@/lib/validation/public-profile';

export interface PublicProfileEditorValues {
  slug: string;
  headline: string;
  description: string;
  city: string;
  areas_served: string[];
  public_phone: string;
  website_url: string;
  published: boolean;
}

interface PublicProfileEditorProps {
  agencyName: string;
  initialValues: PublicProfileEditorValues;
  hasActivePublicForm: boolean;
  isOwner: boolean;
}

export function PublicProfileEditor({
  agencyName,
  initialValues,
  hasActivePublicForm,
  isOwner,
}: PublicProfileEditorProps) {
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();

  const [slug, setSlug] = useState(initialValues.slug);
  const [headline, setHeadline] = useState(initialValues.headline);
  const [description, setDescription] = useState(initialValues.description);
  const [city, setCity] = useState(initialValues.city);
  const [areasServed, setAreasServed] = useState<string[]>(
    initialValues.areas_served
  );
  const [areaInput, setAreaInput] = useState('');
  const [publicPhone, setPublicPhone] = useState(initialValues.public_phone);
  const [websiteUrl, setWebsiteUrl] = useState(initialValues.website_url);
  const [published, setPublished] = useState(initialValues.published);

  const [savedPublishedSlug, setSavedPublishedSlug] = useState<string | null>(
    initialValues.published ? initialValues.slug : null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const normalizedSlugPreview = normalizeAgencySlug(slug) || 'your-agency';
  const safePreviewWebsite = isSafeHttpUrl(websiteUrl);
  const safePreviewTel = formatTelHref(publicPhone);

  function addAreaTag(rawValue: string) {
    if (!isOwner) return;
    const candidates = rawValue
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0 && item.length <= 50);

    if (candidates.length === 0) return;

    setAreasServed((prev) => {
      const next = [...prev];
      for (const candidate of candidates) {
        if (
          next.length < 20 &&
          !next.some((item) => item.toLowerCase() === candidate.toLowerCase())
        ) {
          next.push(candidate);
        }
      }
      return next;
    });
    setAreaInput('');
  }

  function handleAreaKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addAreaTag(areaInput);
    }
  }

  function removeAreaTag(areaToRemove: string) {
    if (!isOwner) return;
    setAreasServed((prev) => prev.filter((item) => item !== areaToRemove));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isOwner || isPending) return;

    setErrorMessage(null);

    const pendingAreas = areaInput.trim()
      ? Array.from(
          new Set([
            ...areasServed,
            ...areaInput
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean),
          ])
        ).slice(0, 20)
      : areasServed;

    if (areaInput.trim()) {
      setAreasServed(pendingAreas);
      setAreaInput('');
    }

    startTransition(async () => {
      const result = await savePublicProfileAction({
        slug,
        headline,
        description,
        city,
        areas_served: pendingAreas,
        public_phone: publicPhone,
        website_url: websiteUrl,
        published,
      });

      if (!result.ok) {
        setErrorMessage(result.message);
        showToast(result.message, 'error');
        return;
      }

      if (result.profile) {
        setSlug(result.profile.slug);
        setHeadline(result.profile.headline);
        setDescription(result.profile.description);
        setCity(result.profile.city);
        setAreasServed(result.profile.areas_served);
        setPublicPhone(result.profile.public_phone);
        setWebsiteUrl(result.profile.website_url);
        setPublished(result.profile.published);
        setSavedPublishedSlug(
          result.profile.published ? result.profile.slug : null
        );
      }

      showToast(result.message, 'success');
    });
  }

  return (
    <div className="space-y-6">
      {/* Public visibility warning */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950"
      >
        <AlertTriangle
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <p className="font-medium">
            Public visibility warning
          </p>
          <p className="text-amber-900">
            When Published is turned on, all fields shown in the editor below
            (agency name, slug, headline, description, city, areas served,
            public phone, and website) become publicly visible at{' '}
            <span className="font-mono text-xs">
              /agencies/{normalizedSlugPreview}
            </span>{' '}
            and indexed by search engines. Lead records and team member emails
            are never exposed.
          </p>
        </div>
      </div>

      {!isOwner && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          Read-only access: only workspace owners can edit or publish the agency
          profile.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Form Column */}
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7"
        >
          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {errorMessage}
            </div>
          )}

          {/* Published Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="space-y-0.5">
              <label
                htmlFor="profile-published"
                className="text-sm font-semibold text-slate-900"
              >
                Published
              </label>
              <p className="text-xs text-slate-600">
                {published
                  ? 'Visible in the public directory and search sitemap.'
                  : 'Hidden draft — visitors to /agencies/slug receive a 404.'}
              </p>
            </div>
            <button
              id="profile-published"
              type="button"
              role="switch"
              aria-checked={published}
              disabled={!isOwner || isPending}
              onClick={() => setPublished((prev) => !prev)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                published ? 'bg-emerald-700' : 'bg-slate-300'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition-transform ${
                  published ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-slug"
                className="block text-sm font-medium text-slate-800"
              >
                Public URL slug <span className="text-red-600">*</span>
              </label>
              <input
                id="profile-slug"
                type="text"
                required
                maxLength={80}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                onBlur={() => setSlug((prev) => normalizeAgencySlug(prev))}
                disabled={!isOwner || isPending}
                placeholder="crescent-estates-lahore"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-50"
              />
              <p className="mt-1 font-mono text-xs text-slate-500">
                /agencies/{normalizedSlugPreview}
              </p>
            </div>

            <div>
              <label
                htmlFor="profile-city"
                className="block text-sm font-medium text-slate-800"
              >
                City
              </label>
              <input
                id="profile-city"
                type="text"
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                disabled={!isOwner || isPending}
                placeholder="Lahore"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="profile-headline"
                className="block text-sm font-medium text-slate-800"
              >
                Headline
              </label>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {headline.length}/120
              </span>
            </div>
            <input
              id="profile-headline"
              type="text"
              maxLength={120}
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              disabled={!isOwner || isPending}
              placeholder="Residential & commercial specialists in DHA Lahore and Bahria Town"
              className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-50"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="profile-description"
                className="block text-sm font-medium text-slate-800"
              >
                About your agency
              </label>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {description.length}/2000
              </span>
            </div>
            <textarea
              id="profile-description"
              rows={5}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={!isOwner || isPending}
              placeholder="Describe your property advisory services, specialties, office hours, and verification standards..."
              className="mt-1.5 block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-50"
            />
          </div>

          {/* Areas Served Tags */}
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <label
                htmlFor="profile-area-input"
                className="block text-sm font-medium text-slate-800"
              >
                Areas served
              </label>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {areasServed.length}/20
              </span>
            </div>

            {isOwner && (
              <div className="mt-1.5 flex gap-2">
                <input
                  id="profile-area-input"
                  type="text"
                  maxLength={50}
                  value={areaInput}
                  onChange={(e) => setAreaInput(e.target.value)}
                  onKeyDown={handleAreaKeyDown}
                  disabled={isPending || areasServed.length >= 20}
                  placeholder="Type an area (e.g. DHA Phase 6) and press Enter"
                  className="block min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20"
                />
                <button
                  type="button"
                  onClick={() => addAreaTag(areaInput)}
                  disabled={
                    isPending || !areaInput.trim() || areasServed.length >= 20
                  }
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 whitespace-nowrap hover:bg-slate-50 disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            )}

            {areasServed.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {areasServed.map((area) => (
                  <span
                    key={area}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    <span>{area}</span>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => removeAreaTag(area)}
                        aria-label={`Remove ${area}`}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-phone"
                className="block text-sm font-medium text-slate-800"
              >
                Public phone
              </label>
              <input
                id="profile-phone"
                type="tel"
                maxLength={30}
                value={publicPhone}
                onChange={(e) => setPublicPhone(e.target.value)}
                disabled={!isOwner || isPending}
                placeholder="+92 300 1234567"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="profile-website"
                className="block text-sm font-medium text-slate-800"
              >
                Website URL
              </label>
              <input
                id="profile-website"
                type="url"
                maxLength={255}
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                disabled={!isOwner || isPending}
                placeholder="https://youragency.pk"
                className="mt-1.5 block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:bg-slate-50"
              />
            </div>
          </div>

          {isOwner && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              {savedPublishedSlug ? (
                <Link
                  href={`/agencies/${encodeURIComponent(savedPublishedSlug)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-emerald-700 underline underline-offset-4 hover:text-emerald-800"
                >
                  <span>View live profile</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : (
                <span className="text-xs text-slate-500">
                  Save with Published enabled to go live.
                </span>
              )}

              <button
                type="submit"
                disabled={isPending}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{isPending ? 'Saving…' : 'Save public profile'}</span>
              </button>
            </div>
          )}
        </form>

        {/* Live Preview Column */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-semibold text-slate-900">
                Public page preview
              </h2>
              <span
                className={`text-xs font-medium ${
                  published ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {published ? 'Published' : 'Draft (not public)'}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="text-xl font-semibold tracking-tight text-slate-900">
                  {agencyName}
                </h3>
                {city.trim() && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    <span>{city.trim()}</span>
                  </p>
                )}
              </div>

              <p className="text-sm font-medium text-slate-800">
                {headline.trim() ||
                  'Add a concise headline (up to 120 characters) summarizing your specialty.'}
              </p>

              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {description.trim() ||
                  'Your plain-text agency overview will appear here once entered.'}
              </p>

              {areasServed.length > 0 && (
                <div className="pt-1">
                  <p className="text-xs font-medium text-slate-500">
                    Areas served
                  </p>
                  <p className="mt-1 text-xs text-slate-700">
                    {areasServed.join(' · ')}
                  </p>
                </div>
              )}

              {(safePreviewTel || safePreviewWebsite) && (
                <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-3 text-xs font-medium text-emerald-700">
                  {safePreviewTel && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{publicPhone.trim()}</span>
                    </span>
                  )}
                  {safePreviewWebsite && (
                    <span className="inline-flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{safePreviewWebsite}</span>
                    </span>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                {hasActivePublicForm
                  ? 'Your active lead capture form will be embedded directly below this profile.'
                  : 'No active public lead form found yet. Activate a form under Public Form to embed it here.'}
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
