"use client";

import dynamic from "next/dynamic";

// Keep the password form and its server action out of public page downloads.
export default dynamic(() => import("./locked-study"));
