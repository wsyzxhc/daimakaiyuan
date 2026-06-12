import os
import time
import json
from flask import Flask, request, jsonify
from ultralytics import YOLO
import paho.mqtt.client as mqtt

app = Flask(__name__)

UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

NODE_ID = "F1_Lobby"

MQTT_BROKER = "broker.emqx.io"
MQTT_PORT = 1883
MQTT_TOPIC = "twin/sensor/f1"

CONF_THRESHOLD = 0.5

TARGET_CLASSES = {
    0: "person",
    2: "car"
}

latest_results = []

model = YOLO("yolov8n.pt")

mqtt_client = mqtt.Client()

try:
    mqtt_client.connect(MQTT_BROKER, MQTT_PORT, 60)
    mqtt_client.loop_start()
    print("[INFO] MQTT 已连接")
except Exception as e:
    print("[ERROR] MQTT 连接失败:", e)


def run_yolo(image_path):
    person_count = 0
    car_count = 0

    results = model(
        image_path,
        classes=list(TARGET_CLASSES.keys()),
        conf=CONF_THRESHOLD,
        verbose=False
    )

    for r in results:
        for box in r.boxes:
            cls_id = int(box.cls[0])

            if cls_id == 0:
                person_count += 1
            elif cls_id == 2:
                car_count += 1

    return person_count, car_count


def process_image(image_path):
    global latest_results

    timestamp = int(time.time())

    person_count, car_count = run_yolo(image_path)

    person_payload = {
        "timestamp": timestamp,
        "node": NODE_ID,
        "entity_type": "person",
        "count": person_count
    }

    car_payload = {
        "timestamp": timestamp,
        "node": NODE_ID,
        "entity_type": "car",
        "count": car_count
    }

    latest_results = [person_payload, car_payload]

    try:
        mqtt_client.publish(MQTT_TOPIC, json.dumps(person_payload))
        mqtt_client.publish(MQTT_TOPIC, json.dumps(car_payload))
        print("[INFO] MQTT 已推送:", latest_results)
    except Exception as e:
        print("[ERROR] MQTT 推送失败:", e)

    return latest_results


@app.route("/", methods=["GET"])
def index():
    return "PC YOLO server is running."


@app.route("/upload", methods=["POST"])
def upload():
    if "image" not in request.files:
        return jsonify({"error": "no image"}), 400

    file = request.files["image"]

    timestamp = int(time.time() * 1000)
    filename = f"{NODE_ID}_{timestamp}.jpg"
    image_path = os.path.join(UPLOAD_DIR, filename)

    file.save(image_path)

    results = process_image(image_path)

    return jsonify({
        "status": "ok",
        "image": filename,
        "results": results
    })


@app.route("/latest", methods=["GET"])
def latest():
    return jsonify(latest_results)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)