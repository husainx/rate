import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Smartphone, LayoutDashboard } from "lucide-react";
import { adminPath } from "@/lib/config/admin-path";

export default function Home() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-8">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-4xl font-bold">
            EYE CARE | Customer Rating Platform
          </CardTitle>
          <CardDescription className="text-lg mt-2">
            Choose your mode
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button asChild size="lg" className="w-full">
            <Link href="/kiosk">
              <Smartphone className="h-5 w-5 mr-2" />
              Kiosk Mode
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary" className="w-full">
            <Link href={adminPath("/analytics")}>
              <LayoutDashboard className="h-5 w-5 mr-2" />
              Admin Dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
