import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecoveryCodes } from "./RecoveryCodes";
import { groupKey } from "@/lib/qr";
import { TotpEnrollment } from "./TotpEnrollment";

const SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
const URI = `otpauth://totp/MDL:ada%40example.rw?secret=${SECRET}&issuer=MDL&algorithm=SHA1&digits=6&period=30`;

describe("TotpEnrollment", () => {
  it("shows a QR code to scan, plus the same secret as a typed setup key", () => {
    render(<TotpEnrollment secret={SECRET} otpauthUri={URI} />);
    expect(screen.getByRole("img", { name: /qr code/i })).toBeInTheDocument();
    expect(screen.getByTestId("totp-secret")).toHaveTextContent(groupKey(SECRET));
    expect(screen.getByRole("link", { name: /open in my authenticator app/i })).toHaveAttribute(
      "href",
      URI,
    );
  });

  it("never puts the secret into the QR code's accessible name", () => {
    render(<TotpEnrollment secret={SECRET} otpauthUri={URI} />);
    expect(screen.getByRole("img", { name: /qr code/i }).getAttribute("aria-label")).not.toContain(
      SECRET,
    );
  });

  it("groups the key in fours for easy typing", () => {
    expect(groupKey("ABCDEFGHIJKL")).toBe("ABCD EFGH IJKL");
  });
});

describe("RecoveryCodes", () => {
  const codes = ["ABCDE-FGHIJ", "KLMNO-PQRST"];

  it("lists the codes and only lets the person continue once they confirm they saved them", () => {
    let done = false;
    render(
      <RecoveryCodes
        codes={codes}
        onDone={() => {
          done = true;
        }}
      />,
    );
    for (const c of codes) expect(screen.getByText(c)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Done" });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(done).toBe(true);
  });

  it("offers copy, download and print", () => {
    render(<RecoveryCodes codes={codes} onDone={() => undefined} />);
    for (const name of ["Copy", "Download", "Print"])
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });
});
