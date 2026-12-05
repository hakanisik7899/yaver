import { describe, expect, it } from "vitest";
import { greetingText, isMobileDevice, spokenGreeting } from "./greeting";

describe("greetingText", () => {
  it("greets the signed-in user by first name", () => {
    expect(greetingText("Hakan")).toBe("Merhaba, Hakan! Ben asistanın Yâver! Bugün ne yapmak istersin?");
    expect(greetingText("  Şükrü Can ")).toBe("Merhaba, Şükrü! Ben asistanın Yâver! Bugün ne yapmak istersin?");
  });

  it("falls back to a plain hello without a usable name", () => {
    expect(greetingText(undefined)).toBe("Merhaba! Ben asistanın Yâver! Bugün ne yapmak istersin?");
    expect(greetingText("")).toBe("Merhaba! Ben asistanın Yâver! Bugün ne yapmak istersin?");
    expect(greetingText("😀")).toBe("Merhaba! Ben asistanın Yâver! Bugün ne yapmak istersin?");
  });
});

describe("spokenGreeting", () => {
  it("spells the name long for desktop voices", () => {
    expect(spokenGreeting("Ayşe")).toBe("Merhaba, Ayşe! Ben asistanın Yaaver! Bugün ne yapmak istersin?");
  });

  it("keeps the dictionary spelling on phones, whose voices read 'Yaaver' as English", () => {
    expect(spokenGreeting("Ayşe", "mobile")).toBe("Merhaba, Ayşe! Ben asistanın Yâver! Bugün ne yapmak istersin?");
  });
});

describe("isMobileDevice", () => {
  it("tells phones and tablets from desktops", () => {
    const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1";
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15";
    const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0";
    expect(isMobileDevice(android)).toBe(true);
    expect(isMobileDevice(iphone)).toBe(true);
    expect(isMobileDevice(mac, 5)).toBe(true); // iPad in desktop mode
    expect(isMobileDevice(mac, 0)).toBe(false);
    expect(isMobileDevice(windows)).toBe(false);
  });
});
