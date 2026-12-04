import { describe, expect, it } from "vitest";
import { amountInWords } from "@/lib/finance/words";

describe("amount in words (Indian format)", () => {
  it.each([
    [118000, "Rupees One Lakh Eighteen Thousand Only"],
    [0, "Rupees Zero Only"],
    [1, "Rupees One Only"],
    [19, "Rupees Nineteen Only"],
    [20, "Rupees Twenty Only"],
    [21, "Rupees Twenty One Only"],
    [100, "Rupees One Hundred Only"],
    [101, "Rupees One Hundred One Only"],
    [1000, "Rupees One Thousand Only"],
    [99999, "Rupees Ninety Nine Thousand Nine Hundred Ninety Nine Only"],
    [100000, "Rupees One Lakh Only"],
    [206500, "Rupees Two Lakh Six Thousand Five Hundred Only"],
    [10000000, "Rupees One Crore Only"],
    [12345678, "Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only"],
    [1000000000, "Rupees One Hundred Crore Only"],
    ["1234.50", "Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only"],
    ["0.05", "Rupees Zero and Five Paise Only"],
    ["99.99", "Rupees Ninety Nine and Ninety Nine Paise Only"],
    [-500, "Minus Rupees Five Hundred Only"],
  ])("%s", (n, words) => expect(amountInWords(n)).toBe(words));

  it("rounds to paise (half up) instead of dropping them", () => expect(amountInWords("10.005")).toBe("Rupees Ten and One Paise Only"));
  it("uses millions for other currencies", () => {
    expect(amountInWords("1500000", "USD")).toBe("US Dollars One Million Five Hundred Thousand Only");
    expect(amountInWords("12.34", "USD")).toBe("US Dollars Twelve and Thirty Four Cents Only");
  });
});
