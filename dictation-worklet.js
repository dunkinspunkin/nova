class NovaDictationProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.weight = 0;
    this.acc = 0;
    this.out = new Int16Array(1600);
    this.count = 0;
    this.active = true;
    this.port.onmessage = (e) => {
      if (e.data === "flush") {
        this.emit();
        this.active = false;
        this.port.postMessage("flushed");
      }
    };
  }
  emit() {
    if (!this.count) return;
    const chunk = this.out.slice(0, this.count);
    this.port.postMessage(chunk.buffer, [chunk.buffer]);
    this.count = 0;
  }
  process(inputs) {
    if (!this.active) return false;
    const input = inputs[0];
    if (input && input.length) {
      const ch = input[0];
      for (let i = 0; i < ch.length; i++) {
        let x = ch[i];
        if (input.length > 1) {
          for (let c = 1; c < input.length; c++) x += input[c][i];
          x /= input.length;
        }
        let remaining = 1;
        while (remaining > 1e-9) {
          const take = Math.min(remaining, this.ratio - this.weight);
          this.acc += x * take;
          this.weight += take;
          remaining -= take;
          if (this.weight >= this.ratio - 1e-9) {
            const v = Math.max(-1, Math.min(1, this.acc / this.weight));
            this.out[this.count++] = v < 0 ? v * 32768 : v * 32767;
            this.acc = 0;
            this.weight = 0;
            if (this.count === this.out.length) this.emit();
          }
        }
      }
    }
    return true;
  }
}
registerProcessor("nova-dictation", NovaDictationProcessor);
