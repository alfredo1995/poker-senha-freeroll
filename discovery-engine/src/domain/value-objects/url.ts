export class Url {
  private readonly value: string;

  private constructor(value: string) {
    this.value = value;
  }

  static create(value: string): Url {
    if (!value || !value.startsWith("http://") && !value.startsWith("https://")) {
      throw new Error(`Invalid URL: ${value}`);
    }
    try {
      new URL(value);
    } catch {
      throw new Error(`Invalid URL: ${value}`);
    }
    return new Url(value);
  }

  toString(): string {
    return this.value;
  }

  domain(): string {
    try {
      return new URL(this.value).hostname.replace("www.", "");
    } catch {
      return "";
    }
  }
}
