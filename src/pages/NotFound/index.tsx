import { PageHeader } from '@/components/PageHeader.tsx';
import { LinkButton } from '@/components/ui/Button.tsx';

export default function NotFoundPage() {
  return (
    <>
      <PageHeader
        title="Page not found"
        description="No page has this address. Search with Ctrl K, or start from one of these."
      />
      <div className="flex flex-wrap gap-2">
        <LinkButton variant="primary" to="/overview">
          Overview
        </LinkButton>
        <LinkButton to="/candidates">Candidates</LinkButton>
        <LinkButton to="/archive">Archive</LinkButton>
      </div>
    </>
  );
}
