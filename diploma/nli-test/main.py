import argparse

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer

MODEL = "cointegrated/rubert-base-cased-nli-threeway"
REVISION = "920cbb52ef830e94461bf141ec2119979b6049e2"


def main():
    parser = argparse.ArgumentParser(description="Проверка RuBERT на двух фразах.")
    parser.add_argument("--device", choices=["cpu", "mps"])
    args = parser.parse_args()
    mps_available = torch.backends.mps.is_available()
    if args.device == "mps" and not mps_available:
        parser.error("MPS недоступен на этой машине.")

    device = args.device or ("mps" if mps_available else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
    model = AutoModelForSequenceClassification.from_pretrained(
        MODEL, revision=REVISION, use_safetensors=True,
    ).to(device).eval()
    inputs = tokenizer(
        "Архив доступен всем сотрудникам.",
        "Ни один сотрудник не имеет доступа к архиву.",
        return_tensors="pt",
    ).to(device)
    with torch.inference_mode():
        scores = model(**inputs).logits.softmax(dim=-1)[0].tolist()
    print({label: round(scores[index], 4) for index, label in model.config.id2label.items()})


if __name__ == "__main__":
    main()
