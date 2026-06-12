const mqtt = require('mqtt');

// ================= MQTT 配置 =================
const MQTT_BROKER = 'mqtt://broker.emqx.io:1883';
const TOPIC_DETECTION = 'twin/sensor/f1';
const TOPIC_LOCATION = 'building/digital_twin/location';

// ============================================

const client = mqtt.connect(MQTT_BROKER);

let entities = [];
let realTimeCounts = { person: 0, car: 0 };
let reconcileTimer = null;

// 生成唯一 ID
function generateId(type) {
  const prefix = type === 'person' ? 'person' : 'car';
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
}

// 实体同步（全量重建）
function reconcileEntities() {
  console.log('\n🔄 开始同步实体池...');

  // 删除旧实体通知
  entities.forEach(entity => sendEntityRemoval(entity.id));
  entities = [];

  // 重建人物
  for (let i = 0; i < realTimeCounts.person; i++) {
    const newEntity = {
      id: generateId('person'),
      entity_type: 'person',
      zone_id: `A${Math.floor(Math.random() * 5) + 1}`,
      x: (Math.random() - 0.5) * 15,
      y: (Math.random() - 0.5) * 15
    };
    entities.push(newEntity);
    sendEntityLocation(newEntity);
    console.log(`👤 创建人物: ${newEntity.id}`);
  }

  // 重建车辆
  for (let i = 0; i < realTimeCounts.car; i++) {
    const newEntity = {
      id: generateId('car'),
      entity_type: 'car',
      zone_id: `P${Math.floor(Math.random() * 3) + 1}`,
      x: (Math.random() - 0.5) * 20,
      y: (Math.random() - 0.5) * 20
    };
    entities.push(newEntity);
    sendEntityLocation(newEntity);
    console.log(`🚗 创建车辆: ${newEntity.id}`);
  }

  console.log(`✅ 实体同步完成 | 人=${realTimeCounts.person} | 车=${realTimeCounts.car}`);
}

// MQTT 发送函数
function sendEntityLocation(entity) {
  const payload = {
    id: entity.id,
    timestamp: Date.now(),
    zone_id: entity.zone_id,
    entity_type: entity.entity_type,
    coordinates: { x: entity.x.toFixed(3), y: entity.y.toFixed(3) }
  };
  client.publish(TOPIC_LOCATION, JSON.stringify(payload));
}

function sendEntityRemoval(id) {
  client.publish(TOPIC_LOCATION, JSON.stringify({
    id: id,
    timestamp: Date.now(),
    action: 'remove'
  }));
}

// 实体动画
function animateEntities() {
  entities.forEach(entity => {
    entity.x += (Math.random() - 0.5) * 1.2;
    entity.y += (Math.random() - 0.5) * 1.2;
    entity.x = Math.max(-25, Math.min(25, entity.x));
    entity.y = Math.max(-25, Math.min(25, entity.y));

    if (Math.random() < 0.05) {
      entity.zone_id = entity.entity_type === 'person' 
        ? `A${Math.floor(Math.random() * 5) + 1}` 
        : `P${Math.floor(Math.random() * 3) + 1}`;
    }
    sendEntityLocation(entity);
  });
}

// ================= MQTT 事件 =================
client.on('connect', () => {
  console.log('✅ 已连接 MQTT Broker');
  console.log(`📡 Broker: ${MQTT_BROKER}`);

  client.subscribe(TOPIC_DETECTION, (err) => {
    if (!err) {
      console.log(`📡 已订阅: ${TOPIC_DETECTION}`);
      console.log('🎯 等待 Python YOLO 检测数据...\n');
    }
  });

  // 动画循环
  setInterval(() => {
    if (entities.length > 0) {
      animateEntities();
      const p = entities.filter(e => e.entity_type === 'person').length;
      const c = entities.filter(e => e.entity_type === 'car').length;
      console.log(`📊 实时统计 | 人=${p} | 车=${c}`);
    }
  }, 2000);
});

client.on('message', (topic, message) => {
  if (topic !== TOPIC_DETECTION) return;

  try {
    const data = JSON.parse(message.toString());
    console.log(`📥 收到检测: ${data.entity_type}=${data.count}`);

    if (data.entity_type === 'person') {
      realTimeCounts.person = data.count;
    } else if (data.entity_type === 'car') {
      realTimeCounts.car = data.count;
    }

    // 合并刷新（避免连续两次重建）
    clearTimeout(reconcileTimer);
    reconcileTimer = setTimeout(reconcileEntities, 80);
  } catch (err) {
    console.error('❌ MQTT 数据解析失败:', err);
  }
});

client.on('error', (err) => {
  console.error('❌ MQTT 连接错误:', err);
});

console.log('🚀 数字孪生 MQTT 中间层启动');