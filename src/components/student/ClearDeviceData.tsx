"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { clearLocalData } from "@/lib/student/local-store";
import { notifyStorageChange } from "./useStorageItem";

/** Clears bookmarks, problem reports and the weekly target from this browser. Unsent answers are kept. */
export function ClearDeviceData() {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div className="flex flex-col gap-3">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink">
            Remove your bookmarks, reports and weekly target from this browser?
          </span>
          <Button
            variant="danger"
            onClick={() => {
              clearLocalData(window.localStorage);
              notifyStorageChange();
              setConfirming(false);
              setMessage("Cleared from this browser.");
            }}
          >
            Clear
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div>
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Clear data on this device
          </Button>
        </div>
      )}
      <span role="status" className="text-sm text-ink-muted">
        {message}
      </span>
    </div>
  );
}
