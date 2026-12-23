const tokens = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*|\b(?:int|char|unsigned|void|if|else|while|for|return|typedef|struct|NULL|sizeof)\b|\b\d+\b|\b\w+(?=\())/g;

export function CodeTrace({ code }: { code: string }) {
  return (
    <pre className="trace" aria-label="C code"><code>{code.split("\n").map((line, index) => (
      <span key={index} className="trace-line" data-number={index + 1}>
        {line.split(tokens).map((part, i) => {
          if (i % 2 === 0) return part;
          const color = /^["']/.test(part) ? "#a8dbb3" : part.startsWith("//") ? "#969dac"
            : /^\d/.test(part) ? "#ffc784" : line.includes(`${part}(`) ? "#8dcaff" : "#ccafff";
          return <span key={i} style={{ color }}>{part}</span>;
        })}
      </span>
    ))}</code></pre>
  );
}
