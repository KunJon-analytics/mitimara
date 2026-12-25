"use client";

import React from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import useCurrentSession from "@/components/providers/session-provider";

const UserNavLogout = () => {
  const { logout, isPending } = useCurrentSession();

  const signout = () => {
    logout();
    toast.success("Signed out");
  };

  return (
    <DropdownMenuItem onClick={signout} disabled={isPending}>
      <LogOut className="h-4 w-4" aria-hidden="true" />
      Log out
    </DropdownMenuItem>
  );
};

export default UserNavLogout;
