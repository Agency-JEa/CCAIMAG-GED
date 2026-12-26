"use client";

import dynamic from "next/dynamic";

export const Demarrage = dynamic(() => import("@/maquette/Maquette"), { ssr: false });
