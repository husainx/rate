import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";

interface PageHeaderProps {
  title: string;
  backHref?: string;
  backLabel?: string;
  action?: React.ReactNode;
}

export function PageHeader({
  title,
  backHref,
  backLabel = "Back",
  action,
}: PageHeaderProps) {
  return (
    <>
      <div className="fixed top-0 left-64 right-0 z-30 px-6 py-6 border-b border-border backdrop-blur-sm bg-background/95">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            {backHref && (
              <Button variant="ghost" size="sm" asChild>
                <Link href={backHref}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  {backLabel}
                </Link>
              </Button>
            )}
            <h1 className="text-2xl font-semibold">{title}</h1>
          </div>
          {action && <div>{action}</div>}
        </div>
      </div>
      {/* Spacer to push content below fixed header */}
      <div className="h-[73px] flex-shrink-0" />
    </>
  );
}
