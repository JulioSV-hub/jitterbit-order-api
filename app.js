const express = require("express");
const db = require("./database");

const app = express();
const PORT = 3000;

app.use(express.json());

function mapOrderPayload(payload) {
  const numeroPedido = payload.numeroPedido;
  const valorTotal = payload.valorTotal;
  const dataCriacao = payload.dataCriacao;
  const items = payload.items;

  if (!numeroPedido || valorTotal === undefined || !dataCriacao || !Array.isArray(items)) {
    throw new Error("Payload inválido. Verifique numeroPedido, valorTotal, dataCriacao e items.");
  }

  return {
    orderId: numeroPedido,
    value: Number(valorTotal),
    creationDate: new Date(dataCriacao).toISOString(),
    items: items.map((item) => ({
      productId: Number(item.idItem),
      quantity: Number(item.quantidadeItem),
      price: Number(item.valorItem)
    }))
  };
}

function validateMappedOrder(order) {
  if (!order.orderId || typeof order.orderId !== "string") {
    return "orderId inválido.";
  }

  if (isNaN(order.value)) {
    return "value inválido.";
  }

  if (!order.creationDate || order.creationDate === "Invalid Date") {
    return "creationDate inválido.";
  }

  if (!Array.isArray(order.items) || order.items.length === 0) {
    return "items deve ser um array com pelo menos um item.";
  }

  for (const item of order.items) {
    if (isNaN(item.productId) || isNaN(item.quantity) || isNaN(item.price)) {
      return "Há itens com productId, quantity ou price inválidos.";
    }
  }

  return null;
}

app.get("/", (req, res) => {
  res.status(200).json({
    message: "API de pedidos funcionando."
  });
});

app.post("/order", (req, res) => {
  try {
    const mappedOrder = mapOrderPayload(req.body);
    const validationError = validateMappedOrder(mappedOrder);

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    db.get(
      "SELECT orderId FROM Orders WHERE orderId = ?",
      [mappedOrder.orderId],
      (selectErr, existingOrder) => {
        if (selectErr) {
          return res.status(500).json({ error: "Erro ao verificar pedido existente." });
        }

        if (existingOrder) {
          return res.status(409).json({ error: "Pedido já existe." });
        }

        db.run("BEGIN TRANSACTION");

        db.run(
          "INSERT INTO Orders (orderId, value, creationDate) VALUES (?, ?, ?)",
          [mappedOrder.orderId, mappedOrder.value, mappedOrder.creationDate],
          function (orderErr) {
            if (orderErr) {
              db.run("ROLLBACK");
              return res.status(500).json({ error: "Erro ao inserir pedido." });
            }

            const stmt = db.prepare(
              "INSERT INTO Items (orderId, productId, quantity, price) VALUES (?, ?, ?, ?)"
            );

            try {
              for (const item of mappedOrder.items) {
                stmt.run([
                  mappedOrder.orderId,
                  item.productId,
                  item.quantity,
                  item.price
                ]);
              }

              stmt.finalize((finalizeErr) => {
                if (finalizeErr) {
                  db.run("ROLLBACK");
                  return res.status(500).json({ error: "Erro ao inserir itens do pedido." });
                }

                db.run("COMMIT", (commitErr) => {
                  if (commitErr) {
                    db.run("ROLLBACK");
                    return res.status(500).json({ error: "Erro ao finalizar transação." });
                  }

                  return res.status(201).json({
                    message: "Pedido criado com sucesso.",
                    data: mappedOrder
                  });
                });
              });
            } catch (itemErr) {
              stmt.finalize();
              db.run("ROLLBACK");
              return res.status(500).json({ error: "Erro ao processar itens do pedido." });
            }
          }
        );
      }
    );
  } catch (error) {
    return res.status(400).json({
      error: error.message
    });
  }
});

app.get("/order/:orderId", (req, res) => {
  const { orderId } = req.params;

  db.get(
    "SELECT * FROM Orders WHERE orderId = ?",
    [orderId],
    (orderErr, order) => {
      if (orderErr) {
        return res.status(500).json({ error: "Erro ao buscar pedido." });
      }

      if (!order) {
        return res.status(404).json({ error: "Pedido não encontrado." });
      }

      db.all(
        "SELECT productId, quantity, price FROM Items WHERE orderId = ?",
        [orderId],
        (itemsErr, items) => {
          if (itemsErr) {
            return res.status(500).json({ error: "Erro ao buscar itens do pedido." });
          }

          return res.status(200).json({
            orderId: order.orderId,
            value: order.value,
            creationDate: order.creationDate,
            items
          });
        }
      );
    }
  );
});

app.get("/order/list", (req, res) => {
  db.all("SELECT * FROM Orders", [], (ordersErr, orders) => {
    if (ordersErr) {
      return res.status(500).json({ error: "Erro ao listar pedidos." });
    }

    if (!orders || orders.length === 0) {
      return res.status(200).json([]);
    }

    const result = [];
    let processed = 0;

    orders.forEach((order) => {
      db.all(
        "SELECT productId, quantity, price FROM Items WHERE orderId = ?",
        [order.orderId],
        (itemsErr, items) => {
          if (itemsErr) {
            return res.status(500).json({ error: "Erro ao buscar itens dos pedidos." });
          }

          result.push({
            orderId: order.orderId,
            value: order.value,
            creationDate: order.creationDate,
            items
          });

          processed++;

          if (processed === orders.length) {
            return res.status(200).json(result);
          }
        }
      );
    });
  });
});

app.put("/order/:orderId", (req, res) => {
  const { orderId } = req.params;

  try {
    const mappedOrder = mapOrderPayload(req.body);
    const validationError = validateMappedOrder(mappedOrder);

    if (validationError) {
      return res.status(400).json({ error: validationError });
    }

    db.get(
      "SELECT orderId FROM Orders WHERE orderId = ?",
      [orderId],
      (selectErr, existingOrder) => {
        if (selectErr) {
          return res.status(500).json({ error: "Erro ao verificar pedido." });
        }

        if (!existingOrder) {
          return res.status(404).json({ error: "Pedido não encontrado." });
        }

        db.run("BEGIN TRANSACTION");

        db.run(
          "UPDATE Orders SET orderId = ?, value = ?, creationDate = ? WHERE orderId = ?",
          [mappedOrder.orderId, mappedOrder.value, mappedOrder.creationDate, orderId],
          function (updateErr) {
            if (updateErr) {
              db.run("ROLLBACK");
              return res.status(500).json({ error: "Erro ao atualizar pedido." });
            }

            db.run(
              "DELETE FROM Items WHERE orderId = ? OR orderId = ?",
              [orderId, mappedOrder.orderId],
              (deleteItemsErr) => {
                if (deleteItemsErr) {
                  db.run("ROLLBACK");
                  return res.status(500).json({ error: "Erro ao atualizar itens do pedido." });
                }

                const stmt = db.prepare(
                  "INSERT INTO Items (orderId, productId, quantity, price) VALUES (?, ?, ?, ?)"
                );

                try {
                  for (const item of mappedOrder.items) {
                    stmt.run([
                      mappedOrder.orderId,
                      item.productId,
                      item.quantity,
                      item.price
                    ]);
                  }

                  stmt.finalize((finalizeErr) => {
                    if (finalizeErr) {
                      db.run("ROLLBACK");
                      return res.status(500).json({ error: "Erro ao inserir itens atualizados." });
                    }

                    db.run("COMMIT", (commitErr) => {
                      if (commitErr) {
                        db.run("ROLLBACK");
                        return res.status(500).json({ error: "Erro ao finalizar atualização." });
                      }

                      return res.status(200).json({
                        message: "Pedido atualizado com sucesso.",
                        data: mappedOrder
                      });
                    });
                  });
                } catch (itemErr) {
                  stmt.finalize();
                  db.run("ROLLBACK");
                  return res.status(500).json({ error: "Erro ao processar atualização dos itens." });
                }
              }
            );
          }
        );
      }
    );
  } catch (error) {
    return res.status(400).json({
      error: error.message
    });
  }
});

app.delete("/order/:orderId", (req, res) => {
  const { orderId } = req.params;

  db.get(
    "SELECT orderId FROM Orders WHERE orderId = ?",
    [orderId],
    (selectErr, existingOrder) => {
      if (selectErr) {
        return res.status(500).json({ error: "Erro ao verificar pedido." });
      }

      if (!existingOrder) {
        return res.status(404).json({ error: "Pedido não encontrado." });
      }

      db.run("BEGIN TRANSACTION");

      db.run("DELETE FROM Items WHERE orderId = ?", [orderId], (deleteItemsErr) => {
        if (deleteItemsErr) {
          db.run("ROLLBACK");
          return res.status(500).json({ error: "Erro ao deletar itens do pedido." });
        }

        db.run("DELETE FROM Orders WHERE orderId = ?", [orderId], function (deleteOrderErr) {
          if (deleteOrderErr) {
            db.run("ROLLBACK");
            return res.status(500).json({ error: "Erro ao deletar pedido." });
          }

          db.run("COMMIT", (commitErr) => {
            if (commitErr) {
              db.run("ROLLBACK");
              return res.status(500).json({ error: "Erro ao finalizar exclusão." });
            }

            return res.status(200).json({
              message: "Pedido deletado com sucesso."
            });
          });
        });
      });
    }
  );
});

app.use((req, res) => {
  res.status(404).json({
    error: "Rota não encontrada."
  });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});