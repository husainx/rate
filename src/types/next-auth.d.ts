import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface User {
    vendorId?: string;
  }

  interface Session {
    user: {
      id: string;
      email: string;
      name?: string;
      role: string;
      vendorId?: string;
      selectedVendorId?: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    email?: string;
    name?: string;
    vendorId?: string;
    role?: string;
    selectedVendorId?: string;
    lastVerified?: number;
  }
}
